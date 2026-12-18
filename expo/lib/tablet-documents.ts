// The website triggers exports via anchor.click(), including detached anchors.
// Retain the Blob until the click because the page revokes its URL synchronously.
export const documentBridge = `(function(){
  if (location.origin !== 'https://www.handaryeoncamp.space' || window !== top || window.__campDocuments) return;
  window.__campDocuments = true;
  const send = data => window.ReactNativeWebView.postMessage(JSON.stringify(data));
  const files = new Map(), create = URL.createObjectURL, revoke = URL.revokeObjectURL;
  URL.createObjectURL = function(blob) {
    const url = create.call(URL,blob);
    if (blob instanceof Blob) files.set(url,blob);
    return url;
  };
  URL.revokeObjectURL = function(url){files.delete(url);return revoke.call(URL,url)};
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    const file = files.get(this.href), name = this.download;
    if (!file || !name) return click.call(this);
    if (file.size > 15*1024*1024) return send({kind:"tooLarge"});
    const reader = new FileReader();
    reader.onload = () => send({kind:"file",name,data:reader.result.split(",")[1]});
    reader.onerror = () => send({kind:"error"});
    reader.readAsDataURL(file);
  };
  window.print = function(){
    const body = document.body.cloneNode(true);
    body.querySelectorAll('script,iframe,object,embed,form input[type=password],link,meta,base').forEach(e=>e.remove());
    const css = Array.from(document.styleSheets).map(sheet=>{
      try{return Array.from(sheet.cssRules).map(rule=>rule.cssText).join(" ")}catch{return ""}
    }).join(" ");
    send({kind:"print",data:"<style>"+css+"</style>"+body.outerHTML});
  };
})();true;`;

export function parseDocument(message: string) {
  if (message.length > 22 * 1024 * 1024) throw Error("size");
  const { kind, name, data } = JSON.parse(message);
  if (kind === "tooLarge") throw Error("size");
  if (typeof data !== "string" || !data) throw Error("empty");
  if (kind === "print") {
    // Never execute page scripts or load remote assets in the print view.
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"></head>${data}</html>`;
    return { kind: "print" as const, html };
  }
  if (
    kind !== "file" ||
    typeof name !== "string" ||
    !/^[가-힣a-z0-9 _().·-]{1,150}\.(xlsx|pdf|csv|png)$/i.test(name.normalize("NFC")) ||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(data)
  )
    throw Error("invalid");
  return { kind: "file" as const, name: name.normalize("NFC"), data };
}
