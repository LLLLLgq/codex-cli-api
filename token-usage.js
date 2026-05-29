export function extractTokenCount(result) {
  const text = `${result?.stdout ?? ""}\n${result?.stderr ?? ""}`;
  const match = text.match(/tokens used\s*\r?\n\s*([\d,]+)/i);
  if (!match) {
    return 0;
  }
  return Number(match[1].replaceAll(",", ""));
}

export function extractModelName(result) {
  const text = `${result?.stdout ?? ""}\n${result?.stderr ?? ""}`;
  const match = text.match(/^model:\s*(.+)$/im);
  return match?.[1]?.trim() ?? "";
}
