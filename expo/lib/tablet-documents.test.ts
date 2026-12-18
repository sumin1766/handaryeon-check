import { test } from "node:test";
import { strict as assert } from "node:assert";
import { parseDocument, documentBridge } from "./tablet-documents";
import { runInNewContext } from "node:vm";

test("tablet accepts a generated Excel file, rejects paths and unsupported downloads", () => {
  const file = { kind: "file", name: "한다련_신청(전체).xlsx", data: "UEsDBA==" };
  assert.deepEqual(parseDocument(JSON.stringify(file)), file);
  for (const name of ["../신청.xlsx", "/tmp/doc.xlsx", "a.exe", "x.xlsx.html", "x\\a.png"])
    assert.throws(() => parseDocument(JSON.stringify({ ...file, name })));
  assert.throws(() => parseDocument(JSON.stringify({ ...file, data: "//;!" })));
  assert.throws(() => parseDocument(JSON.stringify({ kind: "tooLarge" })));
});
test("detached download click before immediate revoke and print view use the website bridge", () => {
  const output: string[] = [];
  class Anchor {
    href = "blob:test";
    download = "명단.xlsx";
    click() {
      throw Error("browser fallback");
    }
  }
  class Blob {}
  class Reader {
    result = "data:application/octet-stream;base64,UEsDBA==";
    onload = () => {};
    readAsDataURL() {
      this.onload();
    }
  }
  const win = { ReactNativeWebView: { postMessage: (m: string) => output.push(m) } };
  const env = {
    location: { origin: "https://www.handaryeoncamp.space" },
    window: win,
    top: win,
    HTMLAnchorElement: Anchor,
    Blob,
    FileReader: Reader,
    URL: { createObjectURL: (_b: Blob) => "blob:test", revokeObjectURL: (_url: string) => {} },
    document: {
      body: {
        cloneNode: () => ({ querySelectorAll: () => [], outerHTML: "<body>테스트 영수증</body>" }),
      },
      styleSheets: [],
    },
  };
  runInNewContext(documentBridge, env);
  const url = env.URL.createObjectURL(new Blob());
  new Anchor().click();
  env.URL.revokeObjectURL(url);
  runInNewContext("window.print()", env);
  assert.equal(parseDocument(output[0]!).kind, "file");
  const job = parseDocument(output[1]!);
  assert.ok(
    job.kind === "print" &&
      job.html.includes("테스트 영수증") &&
      job.html.includes("default-src 'none'"),
  );
});
