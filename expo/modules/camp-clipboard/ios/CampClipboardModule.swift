import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

public class CampClipboardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CampClipboard")
    AsyncFunction("copyTable") { (text: String, html: String) in
      UIPasteboard.general.setItems([[
        UTType.utf8PlainText.identifier: text,
        UTType.html.identifier: Data(html.utf8)
      ]], options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
    }.runOnQueue(.main)
  }
}
