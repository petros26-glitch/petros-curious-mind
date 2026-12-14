import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync("public/js/supabase-client.js", "utf8");
const supabaseUrl = source.match(/url:\s*"([^"]+)"/)?.[1];
const publishableKey = source.match(/publishableKey:\s*"([^"]+)"/)?.[1];
if (!supabaseUrl || !publishableKey) throw new Error("Could not read the public Supabase client configuration.");

const response = await fetch(
  supabaseUrl.replace(/\/$/, "") + "/rest/v1/stories?select=id,title,slug,excerpt,content,image_path,published_at,updated_at&published=eq.true&deleted_at=is.null&order=published_at.desc&limit=1000",
  { headers: { apikey: publishableKey, Authorization: "Bearer " + publishableKey, Accept: "application/json" } }
);
const responseBody = await response.text();
if (!response.ok) throw new Error("Supabase returned HTTP " + response.status + ": " + responseBody);
const stories = JSON.parse(responseBody);
if (!Array.isArray(stories)) throw new Error("Supabase returned an unexpected stories response.");

const base = "https://petroscuriousmind.name.ng";
const logoUrl = base + "/images/logo.png";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const plainText = (value) => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const imageUrl = (value) => {
  const image = String(value || "").trim();
  if (!image) return logoUrl;
  if (/^https:\/\//i.test(image)) return image;
  if (/^\/\//.test(image)) return "https:" + image;
  return logoUrl;
};
// Use Blogger's own resized rendition for social cards. This is the same story cover,
// served at a smaller size for crawlers; the full-resolution cover remains on the page.
const resizeBloggerImage = (value, size) => {
  const url = String(value || "");
  if (!/^https:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "blogger.googleusercontent.com" ||
        parsed.hostname.endsWith(".blogger.googleusercontent.com") ||
        parsed.hostname === "blogspot.com" ||
        parsed.hostname.endsWith(".blogspot.com") ||
        parsed.hostname === "googleusercontent.com" ||
        parsed.hostname.endsWith(".googleusercontent.com")) {
      parsed.pathname = parsed.pathname.replace(/\/s\d+\//i, "/s" + size + "/");
    }
    return parsed.href;
  } catch (_) { return url; }
};
const socialImageUrl = (value) => resizeBloggerImage(value, 600);
const setMeta = (html, attribute, name, value) => {
  const escaped = escapeHtml(value);
  const pattern = new RegExp("<meta\\s+" + attribute + "=\"" + name + "\"\\s+content=\"[^\"]*\"\\s*/?>", "i");
  if (!pattern.test(html)) throw new Error("Missing metadata placeholder: " + name);
  return html.replace(pattern, "<meta " + attribute + "=\"" + name + "\" content=\"" + escaped + "\">");
};
const metaDescription = (value) => { const text = plainText(value) || "Read this folklore story at Petros Curious Mind."; const limit = 160; if (text.length <= limit) return text; const end = text.slice(0, limit).search(/[.!?](?:\s|$)/); if (end >= 85) return text.slice(0, end + 1); return text.slice(0, limit - 1).replace(/\s+\S*$/, "") + "…"; };
const xmlEscape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");


const renderListingCard = (item) => {
  const title = plainText(item.title);
  const excerpt = metaDescription(item.excerpt || item.content);
  const cover = resizeBloggerImage(imageUrl(item.image_path), 480);
  const href = "/stories/" + item.slug + "/";
  return [
    '<article class="story-card">',
    cover ? '<img class="story-image" src="' + escapeHtml(cover) + '" alt="' + escapeHtml(title) + '" width="480" height="360" loading="lazy" decoding="async">' : '<div class="story-art" aria-hidden="true">✧</div>',
    '<div class="story-card-content"><h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(excerpt) + '</p><div class="story-card-actions"><a class="read-story" href="' + escapeHtml(href) + '">Read Story</a></div></div>',
    '</article>'
  ].join("");
};

const template = fs.readFileSync("public/story.html", "utf8");
const outputRoot = path.join("public", "stories");
const legacyOutputRoot = path.join("stories");
fs.rmSync(outputRoot, { recursive: true, force: true });
fs.mkdirSync(outputRoot, { recursive: true });
fs.rmSync(legacyOutputRoot, { recursive: true, force: true });
fs.mkdirSync(legacyOutputRoot, { recursive: true });

const sitemapEntries = [
  { loc: base + "/", priority: "1.0" },
  { loc: base + "/stories.html", priority: "0.9" },
  { loc: base + "/about.html", priority: "0.5" },
  { loc: base + "/contact.html", priority: "0.4" },
  { loc: base + "/privacy.html", priority: "0.2" },
  { loc: base + "/cookies.html", priority: "0.2" },
  { loc: base + "/terms.html", priority: "0.2" }
];

for (const item of stories) {
  if (!item.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) throw new Error("Invalid published story slug: " + String(item.slug));
  const title = plainText(item.title);
  const description = metaDescription(item.excerpt || item.content);
  const cover = resizeBloggerImage(imageUrl(item.image_path), 640);
  const socialCover = socialImageUrl(cover);
  const pageUrl = base + "/stories/" + item.slug + "/";
  if (!title || !cover || !/^https:\/\//i.test(cover)) throw new Error("Invalid metadata or cover image for slug: " + item.slug);

  let html = template;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + escapeHtml(title) + " | Petros Curious Mind</title>");
  html = html.replace(/<link rel="canonical" href="[^"]*">/i, '<link rel="canonical" href="' + escapeHtml(pageUrl) + '">');
  html = setMeta(html, "name", "description", description);
  // Published story pages are the canonical, sitemap-listed URLs; override the noindex template.
  html = setMeta(html, "name", "robots", "index,follow");
  html = setMeta(html, "property", "og:title", title);
  html = setMeta(html, "property", "og:description", description);
  html = setMeta(html, "property", "og:image", socialCover);
  html = setMeta(html, "property", "og:image:secure_url", socialCover);
  html = setMeta(html, "property", "og:image:alt", title);
  html = setMeta(html, "property", "og:url", pageUrl);
  html = setMeta(html, "property", "og:type", "article");
  html = setMeta(html, "name", "twitter:title", title);
  html = setMeta(html, "name", "twitter:description", description);
  html = setMeta(html, "name", "twitter:image", socialCover);
  html = setMeta(html, "name", "twitter:image:alt", title);

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "mainEntityOfPage": { "@type": "WebPage", "@id": pageUrl },
    "headline": title,
    "description": description,
    "image": [socialCover],
    "datePublished": item.published_at || undefined,
    "dateModified": item.updated_at || item.published_at || undefined,
    "author": { "@type": "Organization", "name": "Petros Curious Mind", "url": base + "/" },
    "publisher": {
      "@type": "Organization",
      "name": "Petros Curious Mind",
      "logo": { "@type": "ImageObject", "url": logoUrl }
    }
  };
  const breadcrumbData = {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":base+"/"},{"@type":"ListItem","position":2,"name":"Stories","item":base+"/stories.html"},{"@type":"ListItem","position":3,"name":title,"item":pageUrl}]};
  html = html.replace("</head>", '<script type="application/ld+json">' + JSON.stringify(structuredData).replace(/</g, "\\u003c") + '</script>\n<script type="application/ld+json">' + JSON.stringify(breadcrumbData).replace(/</g, "\\u003c") + "</script>\n</head>");
  html = html.replace('<span data-breadcrumb-current>Story</span>', '<span aria-current="page">' + escapeHtml(title) + '</span>');

  const publishedDate = item.published_at ? new Date(item.published_at).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  }) : "";
  const article = [
    '<article id="storyDetail" class="story-detail-article" data-story-slug="' + escapeHtml(item.slug) + '" data-story-id="' + escapeHtml(item.id) + '">',
    cover !== logoUrl ? '<img class="story-detail-image" src="' + escapeHtml(cover) + '" alt="' + escapeHtml(title) + '" width="640" height="960" loading="eager" fetchpriority="high" decoding="async">' : '<div class="story-art story-detail-placeholder" aria-hidden="true">✧</div>',
    "<h1>" + escapeHtml(title) + "</h1>",
    item.excerpt ? '<p class="story-detail-excerpt">' + escapeHtml(item.excerpt) + "</p>" : "",
    '<div class="story-detail-meta">Published ' + escapeHtml(publishedDate) + "</div>",
    '<div class="story-detail-content">' + escapeHtml(item.content).replace(/\r?\n/g, "<br>") + "</div>",
    "</article>"
  ].filter(Boolean).join("\n");
  const placeholder = /<article id="storyDetail"[^>]*>[\s\S]*?<\/article>/i;
  if (!placeholder.test(html)) throw new Error("Could not locate the story content placeholder in story.html.");
  html = html.replace(placeholder, article);
  // Generated pages live one directory below the site root, so keep site assets and navigation root-relative.
  html = html.replace(/\b(href|src)="(?!https?:\/\/|\/|#|mailto:|tel:)([^"]+)"/gi, '$1="/$2"');

  const directory = path.join(outputRoot, item.slug);
  const legacyDirectory = path.join(legacyOutputRoot, item.slug);
  fs.mkdirSync(directory, { recursive: true });
  fs.mkdirSync(legacyDirectory, { recursive: true });
  fs.writeFileSync(path.join(directory, "index.html"), html, "utf8");
  fs.writeFileSync(path.join(legacyDirectory, "index.html"), html, "utf8");
  sitemapEntries.push({
    loc: pageUrl,
    lastmod: (item.updated_at || item.published_at) ? new Date(item.updated_at || item.published_at).toISOString().slice(0, 10) : undefined,
    priority: "0.8"
  });
}

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapEntries.map((entry) => [
    "  <url>",
    "    <loc>" + xmlEscape(entry.loc) + "</loc>",
    entry.lastmod ? "    <lastmod>" + xmlEscape(entry.lastmod) + "</lastmod>" : "",
    "    <priority>" + entry.priority + "</priority>",
    "  </url>"
  ].filter(Boolean).join("\n")),
  "</urlset>",
  ""
].join("\n");
fs.writeFileSync("public/sitemap.xml", sitemap, "utf8");

const storiesPagePath = "public/stories.html";
let storiesPage = fs.readFileSync(storiesPagePath, "utf8");
const listingStart = "<!-- GENERATED_PUBLISHED_STORY_LINKS_START -->";
const listingEnd = "<!-- GENERATED_PUBLISHED_STORY_LINKS_END -->";
if (!storiesPage.includes(listingStart) || !storiesPage.includes(listingEnd)) {
  throw new Error("Published-story listing markers are missing from stories.html.");
}
const listingHtml = stories.length
  ? stories.map(renderListingCard).join("\n        ")
  : '<p class="empty-state">There are no stories available to read just yet.</p>';
const startIndex = storiesPage.indexOf(listingStart) + listingStart.length;
const endIndex = storiesPage.indexOf(listingEnd);
if (endIndex < startIndex) throw new Error("Published-story listing markers are out of order.");
storiesPage = storiesPage.slice(0, startIndex) + "\n        " + listingHtml + "\n        " + storiesPage.slice(endIndex);
fs.writeFileSync(storiesPagePath, storiesPage, "utf8");

console.log("Generated " + stories.length + " static story pages and refreshed the sitemap.");
