import AppKit

let source = NSImage(contentsOfFile:"niumail.svg")!
let path = CommandLine.arguments[1]
for size in [16,32,128,256,512] {
    for scale in [1,2] {
        let px = size * scale
        let width = CGFloat(px)
        let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:px,pixelsHigh:px,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
        let tile = NSRect(x:width*0.08,y:width*0.08,width:width*0.84,height:width*0.84)
        NSColor.white.setFill()
        NSBezierPath(roundedRect:tile,xRadius:width*0.19,yRadius:width*0.19).fill()
        source.draw(in:tile.insetBy(dx:width*0.11,dy:width*0.11))
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 1 ? "" : "@2x"
        let file = "\(path)/icon_\(size)x\(size)\(suffix).png"
        try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:file))
    }
}
