export const sectionIds = ["policy", "trade", "business", "investing", "tech", "papers", "blindspot"] as const;
export type SectionId = (typeof sectionIds)[number];
export type TechSubGroup = "bio" | "hardtech" | "ai";
export type SourceKind = "rss" | "rsshub" | "api" | "html";

export const sections: Record<SectionId, string> = {
  policy: "政策与监管",
  trade: "全球贸易与供应链",
  business: "商业与产业",
  investing: "资本与投资",
  tech: "前沿科技",
  papers: "顶尖论文",
  blindspot: "反茧房盲盒 · 隐形生意与真实交易",
};

export interface IntelSource {
  id: string;
  name: string;
  section: SectionId;
  subGroup?: TechSubGroup;
  kind: SourceKind;
  url: string;
  website: string;
  rsshubRoute?: string;
  fallbackUrls?: string[];
  /** Match article paths on HTML endpoints, so site navigation is never treated as news. */
  htmlPattern?: string;
  lang: "zh" | "en";
  isMajorNewspaper?: boolean;
  topicTags?: string[];
  paywalled?: boolean;
  enabled: boolean;
}

export const rsshubBaseUrl = (process.env.RSSHUB_BASE_URL || "https://rsshub.app").replace(/\/+$/, "");
export const rsshubMirrors = ["https://rsshub.app", "https://rsshub.rssforever.com", "https://rsshub.pseudoyu.com"]
  .filter((base) => base !== rsshubBaseUrl);

type Entry = Omit<IntelSource, "section" | "subGroup">;
type Options = Partial<Pick<Entry, "lang" | "isMajorNewspaper" | "paywalled" | "topicTags" | "fallbackUrls" | "htmlPattern" | "website" | "enabled">>;

function feed(id: string, name: string, url: string, options: Options = {}): Entry {
  return { id, name, kind: "rss", url, website: new URL(url).origin, lang: "en", enabled: true, ...options };
}

function page(id: string, name: string, url: string, articlePath: RegExp, options: Options = {}): Entry {
  return { ...feed(id, name, url, options), kind: "html", website: url, htmlPattern: articlePath.source };
}

function hub(id: string, name: string, route: string, publisherPage: string, articlePath: RegExp, options: Options = {}): Entry {
  return {
    ...page(id, name, publisherPage, articlePath, options),
    kind: "rsshub",
    url: rsshubBaseUrl + route,
    rsshubRoute: route,
    fallbackUrls: [...(options.fallbackUrls || []), publisherPage],
  };
}

// RSSHub's HTML transform also works for publishers without a dedicated route.
function transform(pageUrl: string, item: string, selectors: { itemTitle?: string; itemLink?: string } = {}) {
  const rules = new URLSearchParams({ item, ...selectors }).toString();
  return `/rsshub/transform/html/${encodeURIComponent(pageUrl)}/${rules}`;
}

const zh = { lang: "zh" } as const;
const major = { isMajorNewspaper: true, paywalled: true };
const synbio = { topicTags: ["synbio"] };

const policy = [
  hub("gov-cn", "中国政府网 · 最新政策", "/gov/zhengce/zuixin", "https://www.gov.cn/zhengce/zuixin/", /\/content_\d+\.htm/, zh),
  hub("miit", "工信部", "/gov/miit/zcwj", "https://www.miit.gov.cn/zwgk/", /\/art\/|\/art_[\da-f]+\.html/, zh),
  hub("ndrc", "国家发改委", "/gov/ndrc/xwdt", "https://www.ndrc.gov.cn/xwdt/xwfb/", /\/t\d+_\d+\.html/, zh),
  page("mofcom", "商务部", "https://www.mofcom.gov.cn/", /\/art\/\d{4}\/art_|\/article\/\w+\/\d{4}/, zh),
  page("nmpa", "国家药监局", "https://www.nmpa.gov.cn/yaowen/ypjgyw/index.html", /\/\d{10,}\.html/, zh),
  page("nhc", "国家卫健委", "https://www.nhc.gov.cn/", /\/\d{6}\/[\da-f]+\.shtml/, zh),
  feed("federal-reserve", "Federal Reserve", "https://www.federalreserve.gov/feeds/press_all.xml"),
  feed("ecb", "European Central Bank", "https://www.ecb.europa.eu/rss/press.html"),
  feed("ec-press", "European Commission", "https://ec.europa.eu/commission/presscorner/api/rss?language=en"),
  feed("fda", "US FDA", "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml", {
    fallbackUrls: ["https://www.fda.gov/news-events/newsroom/press-announcements"],
    htmlPattern: "^/news-events/press-announcements/.+",
  }),
  feed("wsj-world", "WSJ World", "https://feeds.a.dj.com/rss/RSSWorldNews.xml", { ...major, website: "https://www.wsj.com/world" }),
  feed("nyt-world", "NYT World", "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", major),
  feed("nyt-politics", "NYT Politics", "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml", major),
];

const trade = [
  page("trade-remedy", "中国贸易救济信息网", "https://cacs.mofcom.gov.cn/", /\/article\/|\/case\/|\/casestat\/|\/art\/\d{4}\/|\/\d{4,}\/[^/]+\.shtml/, {
    ...zh, ...synbio, fallbackUrls: ["https://trb.mofcom.gov.cn/"],
  }),
  page("china-customs", "海关总署 · 统计发布", "https://www.customs.gov.cn/customs/302249/zfxxgk/2799825/302274/302277/index.html", /\/30227[57]\/(?:\d+\/)+index\.html$/, {
    ...zh, fallbackUrls: ["https://www.customs.gov.cn/customs/302249/zfxxgk/2799825/302274/302275/index.html"],
  }),
  feed("wto", "WTO News", "https://www.wto.org/library/rss/latest_news_e.xml"),
  feed("nikkei-asia", "Nikkei Asia", "https://asia.nikkei.com/rss/feed/nar", major),
  feed("rest-of-world", "Rest of World", "https://restofworld.org/feed/"),
  feed("loadstar", "The Loadstar", "https://theloadstar.com/feed/"),
  feed("supply-chain-dive", "Supply Chain Dive", "https://www.supplychaindive.com/feeds/news/"),
  page("cifnews", "雨果跨境", "https://www.cifnews.com/", /\/article\/\d+/, zh),
  feed("xiaguangshe", "霞光社", "https://xiaguangshe.com/feed/", zh),
];

const hkexPage = "https://www2.hkexnews.hk/New-Listings/New-Listing-Information/Main-Board?sc_lang=zh-HK";
const cninfoPage = "https://www.cninfo.com.cn/new/commonUrl?url=disclosure/ipo/register";
export const cninfoIpoApi = "https://www.cninfo.com.cn/new/hisAnnouncement/query";
const hkexDocument = "a[href*='/listedco/listconews/']";
const business = [
  feed("wsj-business", "WSJ US Business", "https://feeds.a.dj.com/rss/WSJcomUSBusiness.xml", { ...major, website: "https://www.wsj.com/business" }),
  feed("financial-times", "Financial Times", "https://www.ft.com/companies?format=rss", major),
  feed("economist-business", "The Economist · Business", "https://www.economist.com/business/rss.xml", major),
  hub("reuters-business", "Reuters Business", "/reuters/business", "https://www.reuters.com/business/", /-\d{4}-\d{2}-\d{2}\/?$/, major),
  feed("bloomberg-industries", "Bloomberg Industries", "https://feeds.bloomberg.com/industries/news.rss", {
    ...major, website: "https://www.bloomberg.com/industries", fallbackUrls: ["https://www.bloomberg.com/industries"], htmlPattern: "/news/articles/",
  }),
  feed("nyt-business", "NYT Business", "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml", major),
  hub("latepost", "晚点 LatePost", "/latepost", "https://www.latepost.com/", /\/news\/|\/newsDetail|\/article\//, zh),
  page("caixin-business", "财新商业", "https://companies.caixin.com/", /\/\d{4}-\d{2}-\d{2}\/\d+\.html/, { ...zh, paywalled: true }),
  page("yicai", "第一财经 · 产经", "https://www.yicai.com/news/gongsi/", /\/news\/\d+\.html/, zh),
  page("jiemian", "界面 · 产经", "https://www.jiemian.com/lists/4.html", /\/article\/\d+\.html/, zh),
  hub("hkex", "港交所披露易", transform(hkexPage, `tr:has(${hkexDocument})`, {
    itemTitle: "td:nth-child(2)", itemLink: hkexDocument,
  }), hkexPage, /\/listedco\/listconews\//i, zh),
  hub("cninfo-ipo", "巨潮资讯 · 新股", transform(cninfoPage, "a[href*='announcementId'],a[href*='/finalpage/']"), cninfoPage, /\/new\/disclosure\/detail|\/finalpage\//, {
    ...zh, fallbackUrls: [cninfoIpoApi],
  }),
  feed("stratechery", "Stratechery", "https://stratechery.com/feed/", { paywalled: true }),
  feed("not-boring", "Not Boring", "https://www.notboring.co/feed", { paywalled: true }),
  feed("asianometry", "Asianometry", "https://www.asianometry.com/feed"),
];

const fxbaogaoPage = "https://www.fxbaogao.com/category/2";
const hiborPage = "https://www.hibor.com.cn/";
const investing = [
  feed("wsj-markets", "WSJ Markets", "https://feeds.a.dj.com/rss/RSSMarketsMain.xml", { ...major, website: "https://www.wsj.com/finance" }),
  feed("bloomberg-markets", "Bloomberg Markets", "https://feeds.bloomberg.com/markets/news.rss", { ...major, website: "https://www.bloomberg.com/markets" }),
  feed("seeking-alpha", "Seeking Alpha · Market News", "https://seekingalpha.com/market_currents.xml", { paywalled: true }),
  page("pitchbook", "PitchBook News", "https://pitchbook.com/news", /^\/news\/articles\/.+/, { paywalled: true }),
  feed("crunchbase", "Crunchbase News", "https://news.crunchbase.com/feed/"),
  feed("techcrunch-venture", "TechCrunch Venture", "https://techcrunch.com/category/venture/feed/"),
  feed("sec-edgar", "SEC EDGAR", "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&owner=exclude&count=40&output=atom"),
  page("vbdata", "动脉网", "https://www.vbdata.cn/articleList", /\/\d{4,}(?:\.html)?\/?$|\/article\/\d+/i, zh),
  feed("36kr", "36氪创投", "https://36kr.com/feed", { ...zh, fallbackUrls: ["https://36kr.com/information/innovate/"], htmlPattern: "/p/\\d+" }),
  hub("fxbaogao", "发现报告", transform(fxbaogaoPage, "a[href*='/detail/'],a[href*='/view?']"), fxbaogaoPage, /\/(?:detail\/\d+|view$)/, { ...zh, paywalled: true }),
  hub("hibor", "慧博研报", transform(hiborPage, "a[href*='/data/'][href$='.html']"), hiborPage, /\/data\/[\da-f]+\.html/i, { ...zh, paywalled: true }),
  page("oaktree", "Oaktree · Howard Marks", "https://www.oaktreecapital.com/insights", /\/insights\/memo\/[^/]+/, {
    fallbackUrls: ["https://rss.art19.com/the-memo-by-howard-marks"],
  }),
  page("lux-capital", "Lux Capital", "https://www.luxcapital.com/news", /\/content\/|\/news\/[^/]+|\/ideas\/[^/]+/),
  feed("a16z", "a16z", "https://a16z.com/feed/"),
  page("sequoia", "Sequoia Capital", "https://www.sequoiacap.com/articles/", /^\/article\/[^/]+/),
];

const bio = [
  page("synbiobeta", "SynBioBeta", "https://www.synbiobeta.com/read", /\/read\/|\/articles\//, synbio),
  feed("nutraingredients", "NutraIngredients", "https://www.nutraingredients.com/arc/outboundfeeds/rss/", {
    ...synbio, fallbackUrls: ["https://www.nutraingredients.com/"], htmlPattern: "/Article/\\d{4}/",
  }),
  feed("fierce-biotech", "Fierce Biotech", "https://www.fiercebiotech.com/rss/xml", synbio),
  feed("endpoints", "Endpoints News", "https://endpts.com/feed/", { paywalled: true }),
  page("shenghui", "生辉 SynBio", "https://www.sciphi.cn/", /(?:industry|article|news)Detail|\/article\//i, { ...zh, ...synbio }),
  page("pharmcube", "医药魔方", "https://bydrug.pharmcube.com/news", /\/news\/detail\//, zh),
];
const hardtech = [
  feed("canary-media", "Canary Media", "https://www.canarymedia.com/rss.rss"),
  feed("cen", "Chemical & Engineering News", "https://cen.acs.org/feeds/rss/latestnews.xml", { ...synbio, paywalled: true }),
  feed("ieee-spectrum", "IEEE Spectrum", "https://spectrum.ieee.org/feeds/feed.rss"),
  feed("mit-tech-review", "MIT Technology Review", "https://www.technologyreview.com/feed/", { paywalled: true }),
];
const ai = [
  feed("wsj-tech", "WSJ Tech", "https://feeds.a.dj.com/rss/RSSWSJD.xml", { ...major, website: "https://www.wsj.com/tech" }),
  feed("nyt-tech", "NYT Technology", "https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml", major),
  { ...feed("hacker-news", "Hacker News", "https://hacker-news.firebaseio.com/v0/topstories.json", { website: "https://news.ycombinator.com/" }), kind: "api" as const },
  feed("simon-willison", "Simon Willison", "https://simonwillison.net/atom/everything/"),
  feed("import-ai", "Import AI", "https://importai.substack.com/feed"),
];

const papers = [
  feed("nature", "Nature", "https://www.nature.com/nature.rss", { paywalled: true }),
  feed("nature-biotech", "Nature Biotechnology", "https://www.nature.com/nbt.rss", { ...synbio, paywalled: true }),
  feed("nature-materials", "Nature Materials", "https://www.nature.com/nmat.rss", { paywalled: true }),
  feed("nature-energy", "Nature Energy", "https://www.nature.com/nenergy.rss", { paywalled: true }),
  feed("science", "Science", "https://www.science.org/rss/news_current.xml", {
    fallbackUrls: ["https://www.science.org/action/showFeed?type=etoc&feed=rss&jc=science"], paywalled: true,
  }),
  feed("science-translational", "Science Translational Medicine", "https://www.science.org/action/showFeed?type=etoc&feed=rss&jc=stm", { paywalled: true }),
  feed("cell", "Cell", "https://www.cell.com/cell/current.rss", { paywalled: true, fallbackUrls: ["https://rss.sciencedirect.com/publication/science/00928674"] }),
  feed("cell-systems", "Cell Systems", "https://www.cell.com/cell-systems/current.rss", { paywalled: true, fallbackUrls: ["https://rss.sciencedirect.com/publication/science/24054712"] }),
  feed("biorxiv-synbio", "bioRxiv · Synthetic Biology", "https://connect.biorxiv.org/biorxiv_xml.php?subject=synthetic_biology", synbio),
  feed("biorxiv-bioeng", "bioRxiv · Bioengineering", "https://connect.biorxiv.org/biorxiv_xml.php?subject=bioengineering", synbio),
  feed("arxiv-qbio", "arXiv · q-bio", "https://rss.arxiv.org/rss/q-bio"),
  feed("arxiv-condmat", "arXiv · cond-mat", "https://rss.arxiv.org/rss/cond-mat"),
  feed("arxiv-ai", "arXiv · cs.AI", "https://rss.arxiv.org/rss/cs.AI", { topicTags: ["ai"] }),
  page("eurekalert", "EurekAlert! · AAAS", "https://www.eurekalert.org/news-releases/browse", /\/news-releases\/\d+/),
  feed("phys-org", "Phys.org", "https://phys.org/rss-feed/"),
  feed("sciencedaily", "ScienceDaily", "https://www.sciencedaily.com/rss/all.xml"),
];

const blindspot = [
  feed("acquire", "Acquire.com", "https://blog.acquire.com/feed/", { website: "https://blog.acquire.com/" }),
  page("bizbuysell", "BizBuySell", "https://www.bizbuysell.com/businesses-for-sale/", /\/business-opportunity\/[^/]+\/\d+\/?$/i),
  feed("empire-flippers", "Empire Flippers", "https://empireflippers.com/feed/"),
  page("contrarian-thinking", "Contrarian Thinking", "https://contrarianthinking.co/", /\/(?:post|blog|newsletter|articles?|the-boring-business-brief)\/[^/]+|^\/[\w]+(?:-[\w]+){4,}\/?$/),
  ...["sweatystartup", "Entrepreneur", "smallbusiness", "SupplyChain", "importing"].map((community) =>
    feed(`reddit-${community.toLowerCase()}`, `r/${community}`, `https://www.reddit.com/r/${community}/.rss`),
  ),
  page("indie-hackers", "Indie Hackers", "https://www.indiehackers.com/", /^\/post\/.+|^\/article\/.+/),
  feed("product-hunt", "Product Hunt", "https://www.producthunt.com/feed"),
];

function group(section: Exclude<SectionId, "tech">, entries: Entry[]): IntelSource[] {
  return entries.map((entry) => ({ ...entry, section }));
}

function techGroup(subGroup: TechSubGroup, entries: Entry[]): IntelSource[] {
  return entries.map((entry) => ({ ...entry, section: "tech", subGroup }));
}

export const sources: IntelSource[] = [
  ...group("policy", policy),
  ...group("trade", trade),
  ...group("business", business),
  ...group("investing", investing),
  ...techGroup("bio", bio),
  ...techGroup("hardtech", hardtech),
  ...techGroup("ai", ai),
  ...group("papers", papers),
  ...group("blindspot", blindspot),
];
