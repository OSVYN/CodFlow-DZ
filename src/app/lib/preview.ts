export function buildPreviewDoc(publicId: string, mode: string, background = "#F4F5F1"): string {
  const origin = window.location.origin;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html, body { margin: 0; padding: 0; background: ${background}; }
  body { padding: 16px; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", sans-serif; }
  #cf-preview { min-height: 120px; }
</style>
</head>
<body>
  <div id="cf-preview">
    <div data-codflow-form="${publicId}" data-codflow-origin="${origin}" data-codflow-mode="${mode}"></div>
  </div>
  <script src="${origin}/embed/v1.js" defer></script>
</body>
</html>`;
}
