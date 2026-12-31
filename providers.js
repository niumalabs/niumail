export const providers={
  exmail:['腾讯企业邮','imap.exmail.qq.com'],
  aliyun:['阿里企业邮','imap.qiye.aliyun.com'],
  microsoft:['Microsoft 365 / Outlook',null],
  google:['Gmail / Google Workspace',null],
  qq:['QQ 邮箱','imap.qq.com'],
  netease:['网易 163','imap.163.com'],
  netease126:['网易 126','imap.126.com'],
  neteaseWork:['网易企业邮','imap.qiye.163.com'],
  gmailImap:['Gmail · 应用专用密码','imap.gmail.com'],
  custom:['自定义 IMAP','']
}

// Only suggest a service for a known public mail domain. Company domains need
// an explicit provider choice, even when they share the same hosting service.
export function serviceFor(address,googleEnabled=false){
  const parts=address.trim().toLowerCase().split('@')
  if(parts.length!==2||!parts[0])return ''
  switch(parts[1]){
    case 'qq.com':case 'foxmail.com':return 'qq'
    case '163.com':return 'netease'
    case '126.com':return 'netease126'
    case 'gmail.com':case 'googlemail.com':return googleEnabled?'google':'gmailImap'
    case 'outlook.com':case 'hotmail.com':case 'live.com':case 'msn.com':return 'microsoft'
    default:return ''
  }
}

export function defaultBox(accounts){
  return accounts.length>1?'all':accounts[0]?.id||'add'
}

export const smtpHosts={
  exmail:'smtp.exmail.qq.com',aliyun:'smtp.qiye.aliyun.com',qq:'smtp.qq.com',
  netease:'smtp.163.com',netease126:'smtp.126.com',neteaseWork:'smtp.qiye.163.com',gmailImap:'smtp.gmail.com'
}
export function smtpEndpoint(account){
  if(account.provider==='custom')return {host:account.smtpHost,port:account.smtpPort??465}
  return {host:smtpHosts[account.provider],port:465}
}
