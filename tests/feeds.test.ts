import assert from "node:assert/strict";
import test from "node:test";
import { cninfoIpoApi, type IntelSource } from "../config/sources";
import { disclosureRequest, parseDisclosure } from "../scripts/lib/disclosures";
import { canonicalUrl, newestDistinct, parseFeed } from "../scripts/lib/parse";

const source: IntelSource = {
  id: "publisher", name: "Publisher", section: "papers", kind: "rss",
  lang: "en", enabled: true, url: "https://publisher.test/feed",
  website: "https://publisher.test", htmlPattern: "^/news/",
};

test("RSS 2 decodes entities and CDATA, preserving numeric facts and stable links", () => {
  const [story] = parseFeed(
    '<rss><channel><item><title>Trade &amp; policy</title><link>https://publisher.test/news/a?utm_medium=rss&amp;id=2#share</link>'
    + '<description><![CDATA[<p>Costs fell 12.5%.</p>]]></description><pubDate>Mon, 01 Dec 2025 12:00:00 GMT</pubDate></item></channel></rss>',
    source.url, source);
  assert.deepEqual(story, {
    title: "Trade & policy", url: "https://publisher.test/news/a?id=2",
    excerpt: "Costs fell 12.5%.", publishedAt: "2025-12-01T12:00:00.000Z",
  });
});

test("Atom follows alternate article links and nested xml:base", () => {
  const [story] = parseFeed(
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://journal.test/">'
    + '<entry xml:base="articles/"><title>Materials</title><link rel="self" href="/entries/19"/>'
    + '<link rel="alternate" href="19"/><updated>2025-12-02T10:00:00Z</updated></entry></feed>',
    source.url, source);
  assert.equal(story.url, "https://journal.test/articles/19");
  assert.equal(story.publishedAt, "2025-12-02T10:00:00.000Z");
});

test("RDF reads namespaced dates and uses rdf:about for articles without a link", () => {
  const [story] = parseFeed(
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">'
    + '<item rdf:about="https://journal.test/paper"><title>Paper</title><dc:date>2025-11-30</dc:date></item></rdf:RDF>',
    source.url, source);
  assert.equal(story.url, "https://journal.test/paper");
  assert.equal(story.publishedAt, "2025-11-30T00:00:00.000Z");
});

test("deduplication retains the newest article for each stable URL or normalized title", () => {
  const rows = [
    ["Older heading", "/news/1?utm_source=rss", "2025-12-01"],
    ["New: report", "/news/1#read", "2025-12-04"],
    [" NEW REPORT! ", "/news/2", "2025-12-03"],
    ["Distinct", "/news/3", "2025-12-02"],
  ].map(([title, link, publishedAt]) => ({ title, url: canonicalUrl(link, source.website), publishedAt, excerpt: "" }));
  assert.deepEqual(newestDistinct(rows).map((r) => r.title), ["New: report", "Distinct"]);
});

test("HTML fallback filters navigation, off-site links and non-article paths", () => {
  const stories = parseFeed(
    '<html><nav><a href="/news/menu">News and updates</a></nav><a href="/about">About this publisher</a>'
    + '<a href="https://outside.test/news/a">Sponsored story</a><a href="javascript:void(0)">Settings</a>'
    + '<a href="/news/a" title="Published story">Read more</a></html>', source.url, source);
  assert.deepEqual(stories, [{ title: "Published story", url: "https://publisher.test/news/a", excerpt: "", publishedAt: "" }]);
});

test("HKEX download-only links use issuer, category and filing date from the row", () => {
  const page = "https://www2.hkexnews.hk/New-Listings/New-Listing-Information";
  const filing = "https://www1.hkexnews.hk/listedco/listconews/sehk/2025/1201/filing.pdf";
  const result = parseDisclosure("hkex", page,
    '<table><tr><td>01234</td><td>示例股份</td><td></td><td><a href="' + filing + '">下載</a></td><td></td></tr></table>');
  assert.deepEqual(result, [{
    title: "示例股份（01234）｜招股章程", excerpt: "", url: filing, publishedAt: "2025-11-30T16:00:00.000Z",
  }]);
  assert.equal(parseDisclosure("hkex", "https://rsshub.app/fixture", "<rss/>"), undefined);
});

test("CNINFO posts the IPO filter and accepts publisher-hosted disclosure documents", () => {
  const request = disclosureRequest("cninfo-ipo", cninfoIpoApi);
  assert.equal(request.method, "POST");
  assert.ok(request.body?.get("category"));
  const announcement = {
    secName: "示例公司", announcementTitle: "<em>发行</em>公告", adjunctUrl: "finalpage/2025-12-01/123.PDF",
    announcementTime: Date.parse("2025-12-01T00:00:00Z"),
  };
  const stories = parseDisclosure("cninfo-ipo", cninfoIpoApi, JSON.stringify({
    announcements: [announcement, { ...announcement, adjunctUrl: "https://elsewhere.test/file.pdf" }],
  }));
  assert.deepEqual(stories, [{
    title: "示例公司｜发行公告", url: "https://static.cninfo.com.cn/finalpage/2025-12-01/123.PDF",
    publishedAt: "2025-12-01T00:00:00.000Z", excerpt: "",
  }]);
});
