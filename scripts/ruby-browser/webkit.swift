// webkit <pages.json>: loads each {name, url, html} in the Mac's own WebKit (Safari's engine) and prints one JSON line
// {name, result} per page. `url` only gives the page its address: nothing is fetched from it. A 2%-opaque window that
// takes no focus and no clicks, so the page counts as visible.
import AppKit
import WebKit

struct Page: Decodable { let name: String; let url: String; let html: String }
let pages = try JSONDecoder().decode([Page].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1000, height: 700), styleMask: [.borderless], backing: .buffered, defer: false)
window.alphaValue = 0.02
window.ignoresMouseEvents = true
window.orderFrontRegardless()
FileHandle.standardError.write("WebKit \(Bundle(for: WKWebView.self).infoDictionary?["CFBundleVersion"] ?? "?")\n".data(using: .utf8)!)
var index = 0
func next() {
    if index >= pages.count { exit(0) }
    let page = pages[index]; index += 1
    let view = WKWebView(frame: window.contentView!.bounds)
    window.contentView!.subviews.forEach { $0.removeFromSuperview() }
    window.contentView!.addSubview(view)
    view.loadHTMLString(page.html, baseURL: URL(string: page.url))
    var polls = 0
    Timer.scheduledTimer(withTimeInterval: 0.3, repeats: true) { timer in
        polls += 1
        view.evaluateJavaScript("window.__result || ''") { value, _ in
            guard timer.isValid else { return }
            let text = value as? String ?? ""
            if text.isEmpty && polls < 150 { return }
            timer.invalidate()
            let line = try! JSONSerialization.data(withJSONObject: ["name": page.name, "result": text])
            print(String(data: line, encoding: .utf8)!); fflush(stdout)
            next()
        }
    }
}
next()
app.run()
