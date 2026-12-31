import AppKit
import UserNotifications
import ServiceManagement
import WebKit

final class Client: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply, UNUserNotificationCenterDelegate {
    let process = Process()
    let pipe = Pipe()
    let commands = Pipe()
    let writer = DispatchQueue(label:"local.niumail.commands")
    var reads: [String: (Any?,String?)->Void] = [:]
    let testing = CommandLine.arguments.contains("--smoke")
    var window: NSWindow!
    var web: WKWebView!
    var tray: NSStatusItem!
    var origin = ""
    var wakeConfirmed = false
    var quitting = false
    var buffer = ""

    func applicationDidFinishLaunching(_ notification: Notification) {
        #if SOURCE_SMOKE
        guard testing else { fail("仅供内存库自检"); return }
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        process.executableURL = root.appendingPathComponent(".niumail/runtime/bin/node")
        process.arguments = ["desktop/server.mjs","--source-check"]
        #else
        let root = Bundle.main.resourceURL!
        process.executableURL = root.appendingPathComponent("node")
        process.arguments = ["server.mjs"]
        #endif
        let dir = FileManager.default.urls(for:.applicationSupportDirectory, in:.userDomainMask)[0].appendingPathComponent("NiuMail")
        process.currentDirectoryURL = root
        var env = ProcessInfo.processInfo.environment
        env["NIUMAIL_DB"] = testing ? ":memory:" : dir.appendingPathComponent("data.sqlite").path
        env["NIUMAIL_DESKTOP_BRIDGE"] = "1"
        process.standardInput = commands
        process.environment = env
        process.standardOutput = pipe
        pipe.fileHandleForReading.readabilityHandler = { [weak self] file in
            let data = file.availableData
            if data.isEmpty { file.readabilityHandler = nil; return }
            DispatchQueue.main.async { self?.receive(String(decoding:data,as:UTF8.self)) }
        }
        process.terminationHandler = { _ in DispatchQueue.main.async {
            if !self.quitting { self.fail("本地服务已停止，请确认端口 5179 未占用后重新启动。") }
        }}
        do { try process.run() } catch { fail(error.localizedDescription) }
        if testing { DispatchQueue.main.asyncAfter(deadline:.now()+20) { self.fail("启动超时") } }
    }
    func fail(_ reason:String) {
        if testing { print(reason); exit(1) }
        let alert = NSAlert()
        alert.messageText = reason
        alert.runModal()
        NSApp.terminate(nil)
    }
    func receive(_ data:String) {
        buffer += data
        while let i = buffer.firstIndex(of:"\n") {
            let line = String(buffer[..<i])
            buffer.removeSubrange(...i)
            if line.hasPrefix("ready "), let port = Int(line.dropFirst(6)) {
                origin = "http://127.0.0.1:\(port)"
                start()
            } else if testing && line == "wake-ok" {
                wakeConfirmed = true
            } else if line.hasPrefix("query ") {
                let fields = line.split(separator:" ",maxSplits:2)
                if fields.count == 3, let reply = reads.removeValue(forKey:String(fields[1])) {
                    if let bytes = Data(base64Encoded:String(fields[2])),
                       let value = try? JSONSerialization.jsonObject(with:bytes) {
                        reply(value,nil)
                    } else { reply(nil,"请改用本地接口") }
                }
            } else if line.hasPrefix("newmail "), let count = Int(line.dropFirst(8)), count > 0 {
                let content = UNMutableNotificationContent()
                content.title = "NiuMail"
                content.body = "收到 \(count) 封新邮件"
                if !testing { UNUserNotificationCenter.current().add(UNNotificationRequest(identifier:"inbox-"+UUID().uuidString,content:content,trigger:nil)) }
                web?.evaluateJavaScript("window.dispatchEvent(new Event('niumail-incoming')); void 0")
            } else if line == "authorized" {
                web.load(URLRequest(url: URL(string:origin+"/#mail")!,cachePolicy:.reloadIgnoringLocalCacheData))
                web.reload()
                show()
            }
        }
    }
    func start() {
        let config = WKWebViewConfiguration()
        if testing { config.websiteDataStore = .nonPersistent() }
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"niu")
        web = WKWebView(frame:.zero,configuration:config)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(resumeMail), name: NSWorkspace.didWakeNotification, object: nil)
        if !testing { UNUserNotificationCenter.current().delegate = self }
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect:NSMakeRect(0,0,1180,790),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.minSize = NSMakeSize(560,480)
        window.title = "NiuMail · 牛马邮箱"
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        let menu = NSMenu()
        menu.addItem(withTitle:"显示 NiuMail",action:#selector(show),keyEquivalent:"0").target = self
        menu.addItem(withTitle:"关闭窗口，保持后台运行",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        menu.addItem(withTitle:"登录时启动",action:#selector(toggleStartup),keyEquivalent:"").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle:"退出 NiuMail",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        tray = NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        tray.button?.title = "NiuMail"
        tray.menu = menu
        let bar = NSMenu()
        bar.addItem(withTitle:"NiuMail",action:nil,keyEquivalent:"").submenu = menu.copy() as? NSMenu
        let edit = NSMenu(title:"编辑")
        for (title,key,action) in [("撤销","z","undo:"),("剪切","x","cut:"),("复制","c","copy:"),("粘贴","v","paste:"),("全选","a","selectAll:")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        bar.addItem(withTitle:"编辑",action:nil,keyEquivalent:"").submenu = edit
        NSApp.mainMenu = bar
        web.load(URLRequest(url:URL(string:origin+"/")!))
        if !testing { show() }
    }
    @objc func toggleStartup() {
        do {
            let service = SMAppService.mainApp
            if service.status == .enabled { try service.unregister() }
            else if service.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
            else {
                try service.register()
                if service.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
            }
        } catch {
            NSAlert(error:error).runModal()
        }
    }
    @objc func validateMenuItem(_ item:NSMenuItem) -> Bool {
        if item.action == #selector(toggleStartup) {
            item.state = SMAppService.mainApp.status == .enabled ? .on : .off
            return !testing
        }
        return true
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping(Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.absoluteString.hasPrefix(origin+"/") == true,
              let payload=message.body as? [String:Any], let action=payload["op"] as? String else { replyHandler(nil,"来源无效"); return }
        switch action {
        case "query":
            guard reads.count < 16, let query=payload["query"] as? [String:Any],
                  ["work","stats","search"].contains(query["op"] as? String ?? ""),
                  let json = try? JSONSerialization.data(withJSONObject:query), json.count < 16384
            else { replyHandler(nil,"查询不可用"); return }
            let id=UUID().uuidString
            reads[id]=replyHandler
            let bytes=Data((id+" "+json.base64EncodedString()+"\n").utf8)
            let file=commands.fileHandleForWriting
            writer.async { try? file.write(contentsOf:bytes) }
            DispatchQueue.main.asyncAfter(deadline:.now()+4) { [weak self] in
                self?.reads.removeValue(forKey:id)?(nil,"本机查询超时")
            }
        case "print":
            let operation = web.printOperation(with:NSPrintInfo.shared)
            operation.runModal(for:window,delegate:nil,didRun:nil,contextInfo:nil)
            replyHandler(true,nil)
        case "permission":
            UNUserNotificationCenter.current().requestAuthorization(options:[.alert]) { ok,_ in
                DispatchQueue.main.async { replyHandler(ok,nil) }
            }
        case "testNotification":
            guard !testing else { replyHandler(nil,"自检进程不发送系统通知"); return }
            let content = UNMutableNotificationContent()
            content.title = "NiuMail"
            content.body = "后台提醒测试，点击返回今日速览"
            let delay = UNTimeIntervalNotificationTrigger(timeInterval:10,repeats:false)
            let request = UNNotificationRequest(identifier:"notification-test",content:content,trigger:delay)
            UNUserNotificationCenter.current().add(request) { error in
                DispatchQueue.main.async { replyHandler(error == nil,error?.localizedDescription) }
            }
        case "notify", "newMail":
            guard let count=payload["count"] as? Int,count>0 else { replyHandler(nil,"数量无效"); return }
            let content = UNMutableNotificationContent()
            content.title = "NiuMail"
            let inbox = payload["op"] as? String == "newMail"
            content.body = inbox ? "收到 \(count) 封新邮件" : "\(count) 项待办或产品变化需要关注"
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier:inbox ? "newMail" : "focus",content:content,trigger:nil)) { error in
                DispatchQueue.main.async { replyHandler(true,error?.localizedDescription) }
            }
        default: replyHandler(nil,"无效操作")
        }
    }
    @objc func show() { window?.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps:true) }
    func windowShouldClose(_ sender:NSWindow)->Bool { sender.orderOut(nil); return false }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool { show(); return true }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void) {
        completion([.banner,.list])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completion: @escaping () -> Void) {
        DispatchQueue.main.async {
            self.show()
            self.web?.evaluateJavaScript("window.dispatchEvent(new Event('niumail-open-overview')); void 0")
            completion()
        }
    }
    @objc func resumeMail(_ event: Notification) {
        guard !origin.isEmpty, process.isRunning, web != nil else { return }
        kill(process.processIdentifier, SIGUSR2)
        web.evaluateJavaScript("window.dispatchEvent(new Event('niumail-wake')); void 0")
    }
    func applicationWillTerminate(_ notification:Notification) {
        quitting = true
        if process.isRunning { process.terminate() }
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        guard testing else { return }
        DispatchQueue.main.asyncAfter(deadline:.now()+1) {
            self.web.evaluateJavaScript("document.querySelector('article h1')?.textContent") { result,_ in
                guard result as? String == "今日速览" else { self.fail("页面未挂载"); return }
                self.web.evaluateJavaScript("document.querySelector('aside button[aria-label=我的邮箱]')?.click()") { _,_ in
                    DispatchQueue.main.asyncAfter(deadline:.now()+1) {
                        let check = """
                        document.querySelector('article h1')?.textContent === '我的邮箱' &&
                        !!document.querySelector('form.setup input[type=password]') &&
                        document.querySelector('form.setup select')?.options.length >= 10 &&
                        !document.querySelector('form.setup .remember input:checked') &&
                        !document.querySelector('.mailbox [role=alert]')
                        """
                        self.web.evaluateJavaScript(check) { ready,_ in
                            guard ready as? Bool == true else { self.fail("邮箱连接页检查失败"); return }
                            let probe = """
                            const stats = await window.webkit.messageHandlers.niu.postMessage({op:'query',query:{op:'stats'}})
                            return ['reports','files','cached','pending'].every(k => stats[k] === 0)
                            """
                            self.web.callAsyncJavaScript(probe,arguments:[:],in:nil,in:.page) { result in
                                guard case .success(let empty) = result, empty as? Bool == true else {
                                    self.fail("桌面通信或空库检查失败"); return
                                }
                                #if SOURCE_SMOKE
                                self.checkExecutiveDesk()
                                #else
                                self.checkBackground()
                                #endif
                            }
                        }
                    }
                }
            }
        }
    }
    #if SOURCE_SMOKE
    // A nonpersistent WebView and the in-memory source server exercise the
    // compiled client without embedding fixtures in a distributable app.
    func checkExecutiveDesk() {
        guard testing, let script = try? String(contentsOfFile:"demo/native-desk-smoke.js", encoding:.utf8)
        else { fail("缺少本机速览自检脚本"); return }
        web.callAsyncJavaScript("return await (" + script + ")()", arguments:[:], in:nil, in:.page) { result in
            guard case .success(let checked) = result, checked as? Bool == true else {
                self.fail("领导速览自检失败 " + String(describing:result)); return
            }
            print("NiuMail native executive desk OK: two outcomes, one missing, meeting outline, no draft")
            self.checkBackground()
        }
    }
    #endif
    func checkBackground() {
        window.performClose(nil)
        guard !window.isVisible && process.isRunning else { fail("后台检查失败"); return }
        checkWake()
    }
    func checkWake() {
        web.evaluateJavaScript("window.addEventListener('niumail-wake',()=>{window.didResume=true},{once:true});window.addEventListener('niumail-incoming',()=>{window.gotMail=true},{once:true})") { _,_ in
            self.wakeConfirmed = false
            self.receive("newmail 2\n")
            NSWorkspace.shared.notificationCenter.post(name:NSWorkspace.didWakeNotification, object:nil)
            DispatchQueue.main.asyncAfter(deadline:.now()+1) {
                let probe = """
                const stats = await window.webkit.messageHandlers.niu.postMessage({op:'query',query:{op:'stats'}})
                return window.didResume === true && window.gotMail === true && stats.reports === 0
                """
                self.web.callAsyncJavaScript(probe,arguments:[:],in:nil,in:.page) { result in
                    guard self.wakeConfirmed, case .success(let resumed) = result,
                          resumed as? Bool == true, !self.window.isVisible else {
                        self.fail("唤醒后后台通信检查失败"); return
                    }
                    print("NiuMail desktop smoke OK: home, mailbox setup, empty database, bridge, background, simulated incoming and wake")
                    NSApp.terminate(nil)
                }
            }
        }
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == false && url.absoluteString == "about:srcdoc" { decisionHandler(.allow); return }
        if action.shouldPerformDownload && url.scheme=="blob" { decisionHandler(.download); return }
        if url.absoluteString.hasPrefix(origin+"/") { decisionHandler(.allow); return }
        if url.scheme=="https",["accounts.google.com","login.microsoftonline.com","github.com","gitlab.com","gitee.com","exmail.qq.com","qiye.aliyun.com","outlook.office.com","mail.google.com","mail.qq.com","mail.163.com","mail.126.com","qiye.163.com"].contains(url.host ?? "") { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload) { download.delegate = self }
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        completionHandler(panel.runModal() == .OK ? panel.url : nil)
    }
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle:"确定")
        alert.addButton(withTitle:"取消")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }
}
let client = Client()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = client
app.run()
