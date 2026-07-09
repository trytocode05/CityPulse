const fs = require("fs");
const zlib = require("zlib");

function decodePdfString(value) {
  return value
    .replace(/\\([\\()])/g, "$1")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\b/g, "\b")
    .replace(/\\f/g, "\f")
    .replace(/\\(\d{1,3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
}

function extractTextOperators(content) {
  const parts = [];
  const textRegex = /\((?:\\.|[^\\()])*\)\s*Tj|\[(.*?)\]\s*TJ/gms;

  for (const match of content.matchAll(textRegex)) {
    const token = match[0];

    if (token.endsWith("Tj")) {
      const text = token.match(/\(((?:\\.|[^\\()])*)\)\s*Tj/s);
      if (text) {
        parts.push(decodePdfString(text[1]));
      }
      continue;
    }

    const arrayContent = match[1];
    const stringRegex = /\(((?:\\.|[^\\()])*)\)/gms;
    for (const item of arrayContent.matchAll(stringRegex)) {
      parts.push(decodePdfString(item[1]));
    }
  }

  return parts.join("");
}

function extractPdfText(filePath) {
  const data = fs.readFileSync(filePath);
  const streams = [];
  let searchIndex = 0;

  while (searchIndex < data.length) {
    const streamIndex = data.indexOf(Buffer.from("stream"), searchIndex);
    if (streamIndex === -1) {
      break;
    }

    let start = streamIndex + "stream".length;
    if (data[start] === 0x0d && data[start + 1] === 0x0a) start += 2;
    else if (data[start] === 0x0a) start += 1;

    const end = data.indexOf(Buffer.from("endstream"), start);
    if (end === -1) {
      break;
    }

    streams.push(data.slice(start, end));
    searchIndex = end + "endstream".length;
  }

  const texts = [];
  for (const stream of streams) {
    let decoded = null;

    for (const candidate of [stream, tryInflate(stream), tryInflateRaw(stream)]) {
      if (!candidate) continue;
      const content = candidate.toString("latin1");
      const text = extractTextOperators(content).trim();
      if (text) {
        decoded = text;
        break;
      }
    }

    if (decoded) {
      texts.push(decoded);
    }
  }

  return texts.join("\n");
}

function tryInflate(buffer) {
  try {
    return zlib.inflateSync(buffer);
  } catch {
    return null;
  }
}

function tryInflateRaw(buffer) {
  try {
    return zlib.inflateRawSync(buffer);
  } catch {
    return null;
  }
}

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: node scripts/extract-pdf.js <pdf-path>");
  process.exit(1);
}

const text = extractPdfText(filePath);
console.log(text);
