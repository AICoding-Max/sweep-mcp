import { Actor } from 'apify';
import {
  loadHtmlSource,
  convertHtmlToMarkdown,
  extractStructuredDatasets,
  sniffVisualAssets
} from './src/extractor_core.mjs';

await Actor.init();

try {
  const input = (await Actor.getInput()) || {};
  const urls = Array.isArray(input.urls) ? input.urls.filter(Boolean) : [];
  if (urls.length === 0) {
    throw new Error('Input `urls` must contain at least one http(s) URL.');
  }

  for (const targetUrl of urls) {
    const src = await loadHtmlSource({ url: targetUrl, renderJs: false });
    const clipped = convertHtmlToMarkdown(src.html, src.finalUrl, { includeFrontmatter: true });
    const datasets = input.includeTables !== false ? extractStructuredDatasets(src.html, src.finalUrl) : [];
    const assets = input.includeAssets !== false ? sniffVisualAssets(src.html, src.finalUrl) : [];

    // Each pushed item triggers Apify Pay-Per-Result metering automatically!
    await Actor.pushData({
      url: src.finalUrl,
      title: clipped.meta.title,
      description: clipped.meta.description,
      estimatedTokens: clipped.estimatedTokens,
      markdown: clipped.markdown,
      tableCount: datasets.length,
      datasets,
      assetCount: assets.length,
      assets
    });
  }
} finally {
  await Actor.exit();
}
