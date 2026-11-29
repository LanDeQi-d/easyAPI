import Cocoa
import ApplicationServices
import Foundation

let lock = NSLock()
func send(_ value: [String:Any]) { lock.lock(); defer{lock.unlock()}; if let data=try? JSONSerialization.data(withJSONObject:value),let line=String(data:data,encoding:.utf8){ print(line);fflush(stdout) } }
var armed=false, generation=0
var lastInput=Date().timeIntervalSince1970
var tap:CFMachPort?
let marker:Int64=Int64.random(in:1000000...Int64.max)
struct BridgeError:Error { let text:String }
func failure(_ s:String)->BridgeError { BridgeError(text:s) }
func status() throws -> [String:Any] {
 guard let front=NSWorkspace.shared.frontmostApplication,let bundle=front.bundleURL else{throw failure("无法确定前台应用")}
 let appAX=AXUIElementCreateApplication(front.processIdentifier)
 var focused:CFTypeRef?,window:CFTypeRef?
 let focusOK=AXUIElementCopyAttributeValue(appAX,kAXFocusedUIElementAttribute as CFString,&focused) == .success
 var subrole:CFTypeRef?
 if let element=focused { AXUIElementCopyAttributeValue(unsafeBitCast(element,to:AXUIElement.self),kAXSubroleAttribute as CFString,&subrole) }
 let sensitive = !focusOK || (subrole as? String)==(kAXSecureTextFieldSubrole as String)
 guard AXUIElementCopyAttributeValue(appAX,kAXFocusedWindowAttribute as CFString,&window) == .success,let win=window else{throw failure("无法读取当前窗口，请授予辅助功能权限")}
 var titleRef:CFTypeRef?;AXUIElementCopyAttributeValue(unsafeBitCast(win,to:AXUIElement.self),kAXTitleAttribute as CFString,&titleRef)
 let title=(titleRef as? String) ?? ""
 guard let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] else{throw failure("无法读取窗口列表")}
 let owned=windows.filter { ($0[kCGWindowOwnerPID as String] as? Int32)==front.processIdentifier && ($0[kCGWindowLayer as String] as? Int)==0 }
 let matches=owned.filter{($0[kCGWindowName as String] as? String)==title}
 guard let item=(matches.count==1 ? matches.first : owned.count==1 ? owned.first : nil),let wid=item[kCGWindowNumber as String] as? Int,let bounds=item[kCGWindowBounds as String] as? [String:Any],let rect=CGRect(dictionaryRepresentation:bounds as CFDictionary) else{throw failure("窗口目标不明确；请切换到单一目标窗口后继续")}
 return ["hwnd":String(wid),"exe":bundle.path,"title":title,"generation":generation,"sensitive":sensitive,"rect":["x":rect.minX,"y":rect.minY,"width":rect.width,"height":rect.height,"left":rect.minX,"top":rect.minY,"right":rect.maxX,"bottom":rect.maxY]]
}
func startTap() throws {
 guard AXIsProcessTrusted() else { let options=[kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String:true] as CFDictionary;_ = AXIsProcessTrustedWithOptions(options);throw failure("请在系统设置→隐私与安全性→辅助功能中允许 Otti，完成后重启应用") }
 if tap != nil{return}
 let events:[CGEventType]=[.mouseMoved,.leftMouseDown,.rightMouseDown,.otherMouseDown,.leftMouseDragged,.rightMouseDragged,.scrollWheel,.keyDown,.flagsChanged]
 let mask=events.reduce(CGEventMask(0)){ $0 | (CGEventMask(1)<<$1.rawValue) }
 tap=CGEvent.tapCreate(tap:.cgSessionEventTap,place:.headInsertEventTap,options:.listenOnly,eventsOfInterest:mask,callback:{_,type,event,_ in
  if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput { armed=false;send(["type":"fatal","error":"输入监控中断，已停止操作；请重新授权或重启 Otti"]);return Unmanaged.passUnretained(event) }
  if event.getIntegerValueField(.eventSourceUserData) != marker { lastInput=Date().timeIntervalSince1970;generation+=1;if armed {armed=false;send(["type":"takeover"])} }
  return Unmanaged.passUnretained(event)
 },userInfo:nil)
 guard let tap=tap else{throw failure("无法监听用户输入；请允许输入监控并重启，当前不会发送电脑输入")}
 let source=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,tap,0);CFRunLoopAddSource(CFRunLoopGetMain(),source,.commonModes);CGEvent.tapEnable(tap:tap,enable:true)
}
func post(_ event:CGEvent?) { guard let event=event else{return};event.setIntegerValueField(.eventSourceUserData,value:marker);event.post(tap:.cghidEventTap) }
func execute(_ m:[String:Any]) throws -> Any {
 let op=m["op"] as? String ?? ""
 if op=="pause"{armed=false;return ["paused":true]}
 if op=="idle"{return ["idleMs":Int((Date().timeIntervalSince1970-lastInput)*1000)]}
 if op=="status"{return try status()}
 if op=="arm"{try startTap();armed=true;return ["armed":true]}
 if op=="focus_app" || op=="focus" {
  guard armed else{throw failure("用户已接管或控制未授权")}
  if let raw=m["exe"] as? String,let app=NSWorkspace.shared.runningApplications.first(where:{$0.bundleURL?.path==(raw.contains(".app/") ? String(raw.components(separatedBy:".app/")[0])+".app" : raw)}) {app.activate(options:[.activateAllWindows]);return true}
  let state=try status();if state["hwnd"] as? String == m["hwnd"] as? String{return true};throw failure("请手动切换到授权窗口后继续")
 }
 guard armed,let supplied=m["generation"] as? Int,supplied==generation else{throw failure("用户输入后旧操作失效，已拒绝发送")}
 let state=try status();guard !(state["sensitive"] as? Bool ?? true),state["hwnd"] as? String==m["hwnd"] as? String else{throw failure("窗口或敏感输入状态改变，操作已取消")}
 if op=="click" {
  guard let x=m["x"] as? Double,let y=m["y"] as? Double,let r=state["rect"] as? [String:Double],x>=r["left"]!,x<=r["right"]!,y>=r["top"]!,y<=r["bottom"]! else{throw failure("点击必须位于当前授权窗口内")}
  let point=CGPoint(x:x,y:y);post(CGEvent(mouseEventSource:nil,mouseType:.leftMouseDown,mouseCursorPosition:point,mouseButton:.left));post(CGEvent(mouseEventSource:nil,mouseType:.leftMouseUp,mouseCursorPosition:point,mouseButton:.left));return true
 }
 if op=="type"{let text=Array((m["text"] as? String ?? "").utf16);if text.count>4000{throw failure("单次输入过长")};text.withUnsafeBufferPointer{ptr in let down=CGEvent(keyboardEventSource:nil,virtualKey:0,keyDown:true);down?.keyboardSetUnicodeString(stringLength:text.count,unicodeString:ptr.baseAddress);post(down);post(CGEvent(keyboardEventSource:nil,virtualKey:0,keyDown:false))};return true}
 if op=="key"{let keys:[String:CGKeyCode]=["Enter":36,"Tab":48,"Escape":53,"Backspace":51,"Up":126,"Down":125,"Left":123,"Right":124,"Space":49];guard let code=keys[m["key"] as? String ?? ""] else{throw failure("按键不允许")};post(CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:true));post(CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:false));return true}
 if op=="scroll" {let delta=max(-1200,min(1200,m["delta"] as? Int ?? 0));post(CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:1,wheel1:Int32(delta),wheel2:0,wheel3:0));return true}
 throw failure("电脑操作不支持")
}
send(["type":"ready"])
DispatchQueue.global().async { while let line=readLine(){guard let data=line.data(using:.utf8),let m=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any] else{continue};DispatchQueue.main.async{let id=m["id"] ?? 0;do{send(["id":id,"result":try execute(m)])}catch{send(["id":id,"error":(error as? BridgeError)?.text ?? String(describing:error)])}} };DispatchQueue.main.async{exit(0)} }
RunLoop.main.run()
