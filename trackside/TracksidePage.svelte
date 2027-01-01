<script>
  // The Trackside page: status notes, newest first, each with its slug as its id (e.g.
  // ?post=clipper-completes-span-36). It is prerendered at build time (trackside/prerender.js) as /trackside/, the
  // featured updates ({ featured: true }), and as pages of 10 (/trackside/page/1/, /trackside/page/2/, …), each with its
  // own title, description and Open Graph photo; view says which one this is
  import { onMount } from "svelte";
  import { status, asOf, followUpTime } from "../src/lib/status.js";
  import { inline, plainText } from "../src/lib/inline.js";
  import { SITE, REMARK42, threadUrl, fetchRemarkCounts, fetchFrozen } from "../src/lib/comments.js";
  import { fetchHearts, setHeart, automated, markSeen } from "../src/lib/hearts.js";
  import { track } from "../src/lib/track.js";
  import { blogPosting, blogPage, ldScript, isoBC, published, modified } from "../src/lib/seo.js";
  import Icon from "../src/Icon.svelte";
  import ProgressRow from "./ProgressRow.svelte";
  import SIZES from "virtual:photo-sizes";

  let { view = { featured: true } } = $props();

  const MAP = import.meta.env.BASE_URL;
  const TRACKSIDE = `${MAP}trackside/`;

  // a heading's date first: "Oct 31, 2026 at 9:30 AM"
  const heading = (t) => {
    const [time, date] = asOf(t).split(" on ");
    return `${date} at ${time}`;
  };
  // just the date, "Nov 1, 2026", shown under a post's title
  const dateOnly = (t) => asOf(t).split(" on ")[1];
  // just the time, " at 9:30 AM", which a status update's gold date line drops when it won't fit on one line; the
  // leading space isn't drawn (the line's gap spaces it), but keeps the date and time apart for screen readers and copying
  const timeOnly = (t) => ` at ${asOf(t).split(" on ")[0]}`;
  // what an update's heading says: a post's title, or a status update's date and time
  const label = (n) => (n.post && n.title ? n.title : heading(n.time));
  // the addresses of a page of updates (/trackside/ itself is the featured updates), and in full, for the Open Graph tags
  const pageUrl = (p) => `${TRACKSIDE}page/${p}/`;
  const full = (path) => new URL(path, SITE).href;
  // update text cut into pieces: its links and bold (src/lib/inline.js), and outside the links, span numbers ('span 36',
  // 'spans 70 and 71') that link to the map's ?span=N view; a span already in `seen` (linked earlier in the same update)
  // stays plain
  const SPANS = /\b[Ss]pans? \d+(?:(?:, and |, | and )\d+)*/g;
  function spanParts(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(SPANS)) {
      if (m.index > last) out.push({ text: text.slice(last, m.index) });
      const nums = m[0].match(/\d+/g);
      if (nums.length === 1) out.push({ text: m[0], span: +nums[0] });
      else m[0].split(/(\d+)/).forEach((s, i) => s && out.push(i % 2 ? { text: s, span: +s } : { text: s }));
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }
  function parts(text, seen) {
    return inline(text).flatMap((piece) =>
      piece.href
        ? [piece]
        : spanParts(piece.text).map((p) => {
            if (!(p.span >= 1 && p.span <= 105) || seen.has(p.span)) return { text: p.text, bold: piece.bold };
            seen.add(p.span);
            return { ...p, bold: piece.bold };
          }),
    );
  }
  // the linked pieces of every text in an update (summaries, paragraphs, photo captions), in the order they show, keyed by
  // the note, follow-up, paragraph or photo
  function linkPlan(n) {
    const seen = new Set(),
      plan = new Map();
    const add = (key, text) => plan.set(key, parts(text, seen));
    const addPhoto = (p) => p?.caption && add(p, p.caption);
    const addBlock = (list) => list.forEach((m) => (m.photo ? addPhoto(m.photo) : m.text && add(m, m.text)));
    add(n, n.summary);
    addPhoto(n.photo);
    addBlock(n.block);
    [...n.followUps].reverse().forEach((f) => {
      add(f, f.summary);
      addPhoto(f.photo);
      addBlock(f.block);
    });
    return plan;
  }
  // the comment counts of the updates on the page, by thread address (threadUrl() in src/lib/comments.js)
  let counts = $state({});
  // the read-only threads (`comments: readonly`), by slug, as they were when the site was built (trackside/prerender.js)
  let frozen = $state({});
  const commentCount = (n) => (n.comments === "readonly" ? frozen[n.slug]?.count : counts[threadUrl(n.slug)]);
  // the comments button's words: "Leave a comment" until there are some, then the count ("3 comments"); on a read-only
  // update, the comments to read, or "Comments closed" when there are none
  const plural = (c) => `${c} comment${c === 1 ? "" : "s"}`;
  const commentsLabel = (n) =>
    n.comments === "readonly"
      ? commentCount(n)
        ? `Read ${plural(commentCount(n))}`
        : "Comments closed"
      : commentCount(n)
        ? plural(commentCount(n))
        : "Leave a comment";
  // on an update's own page, where the thread is already open below, the comments link is the old quiet one in the
  // actions row: a speech bubble and the count; its label (read aloud, and its tooltip) says "Leave a comment" only where
  // one can be left
  const commentsIconLabel = (n) =>
    commentCount(n)
      ? `Comments (${commentCount(n)})`
      : commentCount(n) === 0 && n.comments === "on"
        ? "Leave a comment"
        : "Comments";

  // the hearts on the updates on the page (src/lib/hearts.js), by slug, and the ones this browser has hearted; the hearts
  // show only once they've loaded, so there's no heart that can't be used when the service is down. views: each
  // update's readers, by slug; null while the service keeps them from this browser
  let hearts = $state({ loaded: false, counts: {}, mine: {}, views: null });

  // An update counts as read once it has been on screen for its reading pause, kept forgiving: a third of it showing,
  // or enough of it to fill a third of the screen (a long update, or one of its photos), for 2 seconds, and a second
  // more for every 40 words past the first 40, up to 5. The time adds up over several looks, while the page is showing.
  // Doing something with an update (its photo, heart, comments, permalink or Read more) counts it at once
  const PAUSE = 2000,
    PAUSE_MAX = 5000,
    WORDS_PER_SECOND_MORE = 40;
  function read(slug) {
    if (markSeen(slug) && hearts.views) hearts.views[slug] = (hearts.views[slug] ?? 0) + 1;
  }
  function watchRead(el, slug) {
    const words = el.querySelector("[data-body]")?.textContent.split(/\s+/).filter(Boolean).length ?? 0;
    let left = Math.min(PAUSE_MAX, PAUSE + (Math.max(0, words - 40) / WORDS_PER_SECOND_MORE) * 1000),
      inView = false,
      since = 0,
      timer;
    const stop = () => {
      if (since) left -= performance.now() - since;
      since = 0;
      clearTimeout(timer);
    };
    const update = () => {
      stop();
      if (!inView || document.visibilityState !== "visible") return;
      since = performance.now();
      timer = setTimeout(() => {
        done();
        read(slug);
      }, left);
    };
    const observer = new IntersectionObserver(
      ([e]) => {
        inView = e.intersectionRatio >= 1 / 3 || e.intersectionRect.height >= (e.rootBounds?.height ?? innerHeight) / 3;
        update();
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    const done = () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return { destroy: done };
  }
  // a short message under a heart that didn't work, by slug, for a few seconds
  let heartNote = $state({});
  // the update whose heart was just tapped on, for its pop
  let popped = $state("");
  // the updates with a heart on its way to the service; a tap meanwhile is sent when it's done
  const sending = new Set();
  // a tap: the heart changes at once, then goes to the service (which takes a moment: it has to solve a proof of work),
  // and changes back if that fails. Not offered at all in a browser that says it's automated
  async function toggleHeart(n) {
    if (automated()) return;
    const slug = n.slug;
    read(slug);
    const on = !hearts.mine[slug];
    hearts.mine[slug] = on;
    hearts.counts[slug] = Math.max(0, (hearts.counts[slug] ?? 0) + (on ? 1 : -1));
    popped = on ? slug : "";
    track("heart", { slug, on });
    if (sending.has(slug)) return;
    sending.add(slug);
    // what the service has
    let saved = !on;
    try {
      while (hearts.mine[slug] !== saved) {
        const want = hearts.mine[slug];
        const count = await setHeart(slug, want);
        saved = want;
        if (hearts.mine[slug] === want) hearts.counts[slug] = count;
      }
    } catch (e) {
      if (hearts.mine[slug] !== saved) {
        hearts.counts[slug] = Math.max(0, hearts.counts[slug] + (saved ? 1 : -1));
        hearts.mine[slug] = saved;
      }
      heartNote[slug] = e.message;
      setTimeout(() => delete heartNote[slug], 4000);
    } finally {
      sending.delete(slug);
    }
  }

  // Pages of 10 updates, newest first
  const PAGE_SIZE = 10;
  const pages = Math.max(1, Math.ceil(status.history.length / PAGE_SIZE));
  const page = $derived(Math.min(Math.max(1, view.page || 1), pages));
  // /trackside/: the newest 10 updates, then every older one with `featured: true`, all in the built page; the pages of
  // updates (/trackside/page/N/) have every update, with page numbers
  const featured = $derived(!!view.featured);
  // the page numbers to show: the first, the last and the ones either side of the current page; a gap of one page shows
  // that page, a longer one an ellipsis ("gap")
  const pageItems = $derived.by(() => {
    const keep = [1, page - 1, page, page + 1, pages].filter((p, i, a) => p >= 1 && p <= pages && a.indexOf(p) === i);
    const out = [];
    let last = 0;
    for (const p of keep.sort((a, b) => a - b)) {
      if (p - last === 2) out.push(p - 1);
      else if (p - last > 2) out.push("gap");
      out.push(p);
      last = p;
    }
    return out;
  });
  // an update's own page, /trackside/<slug>/ ({ slug } as the view): just that update, listed in the sitemap but not linked
  // from the site, and linking only to the first page of Trackside
  const single = $derived(view.slug ? status.history.find((n) => n.slug === view.slug) : null);
  // the page's own 10 updates, as built (on /trackside/, the newest 10, featured or not)
  const pageShown = $derived(single ? [single] : status.history.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
  // on /trackside/, the older featured updates under them, newest first
  const olderFeatured = status.history.slice(PAGE_SIZE).filter((n) => n.featured);
  const shown = $derived(featured ? [...pageShown, ...olderFeatured] : pageShown);

  // what search engines and link previews show: on a page of updates, the page's title, a fixed description, and the
  // newest photo; on an update's own page, its title (or date), its summary, and its own photo
  const singleTitle = $derived(single && (single.title || heading(single.time)));
  const title = $derived(
    single
      ? `${singleTitle} · Clayton Clipper Trackside`
      : featured
        ? "Clayton Clipper Trackside"
        : `Clayton Clipper Trackside, page ${page}`,
  );
  const description = $derived(
    single
      ? plainText(single.summary)
      : "Updates and photos from along the Surrey Langley SkyTrain guideway, following the Clayton Clipper gantry span by span.",
  );
  const image = $derived(
    single ? single.photo || single.block.find((m) => m.photo)?.photo : status.history.find((n) => n.photo)?.photo,
  );
  const url = $derived(full(single ? `${TRACKSIDE}${single.slug}/` : featured ? TRACKSIDE : pageUrl(page)));

  // on the pages of updates, a long update is cut off at CLAMP rem with a fade and a Read more link to its own page; one
  // that would hide less than CLAMP_SLACK rem more shows whole (measured once the page is in the browser, so the built
  // page starts with every update cut off). The slugs of the ones shown whole; a list, since $state doesn't watch a Set.
  // The first update on the featured updates (/trackside/) is never cut off
  const CLAMP = 32,
    CLAMP_SLACK = 6;
  let unclamped = $state([]);
  const clamped = (n) => !single && !(featured && n === shown[0]) && !unclamped.includes(n.slug);
  let copied = $state(false);
  let copyTimer;
  // the permalink icon is a real link to the update's own page, for search engines and for anyone without JavaScript;
  // a plain click copies the address instead, and a cmd-, ctrl-, shift- or middle-click still opens it
  async function copyPermalink(e, n) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    track("copy_permalink", { where: "trackside", slug: n.slug });
    read(n.slug);
    try {
      await navigator.clipboard.writeText(full(`${TRACKSIDE}${n.slug}/`));
      copied = true;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = false), 1800);
    } catch (error) {
      console.error("Could not copy permalink", error);
    }
  }
  // ?embed (trackside/index.html): the page in the Leash Log's preview, where a tap on a link that would leave the page
  // opens it in a new window instead: the phone's web view hands that to the default browser, and the web's iframe opens
  // a new tab, so the preview stays put. A link that's handled already (the permalink, which copies) and a jump down
  // this page (the comments link) work as usual
  function embedClick(e) {
    const a = e.target.closest?.("a[href]");
    if (e.defaultPrevented || !a) return;
    const to = new URL(a.href, location.href);
    if (to.origin === location.origin && to.pathname === location.pathname && to.hash) return;
    a.target = "_blank";
    a.rel = "noopener";
  }
  onMount(() => {
    if (!document.documentElement.classList.contains("embedded")) return;
    document.addEventListener("click", embedClick);
    return () => document.removeEventListener("click", embedClick);
  });
  onMount(() => {
    if (single) cameFrom = whereFrom();
    const params = new URLSearchParams(location.search),
      // the old #slug links still work
      id = params.get("post") ?? location.hash.slice(1);
    // one request to the comment server for the whole page's counts, for the updates whose comments are on; the read-only
    // threads come from the site itself, and only when the page has one
    fetchExtras(shown);
    // comments are on the updates' own pages now: an old ?post=<slug>&comments link goes to its thread there
    if (id && params.has("comments") && status.history.some((n) => n.slug === id))
      return location.replace(`${TRACKSIDE}${id}/#comments`);
    if (!single) measureClamps();
    if (id) document.getElementById(id)?.scrollIntoView();
  });
  // the comment counts for updates whose comments are on (one request to the comment server for them all), and the
  // read-only threads, which come from the site itself, only when one of the updates has one
  function fetchExtras(list) {
    const live = list.filter((n) => n.comments === "on");
    if (live.length) fetchRemarkCounts(live.map((n) => threadUrl(n.slug))).then((c) => (counts = { ...counts, ...c }));
    if (!Object.keys(frozen).length && list.some((n) => n.comments === "readonly"))
      fetchFrozen().then((f) => (frozen = f));
    // the hearts, in one request for the page too
    fetchHearts(list.slice(0, 50).map((n) => n.slug)).then(
      (h) =>
        h &&
        (hearts = {
          loaded: true,
          counts: { ...hearts.counts, ...h.counts },
          mine: { ...hearts.mine, ...h.mine },
          views: h.views && { ...hearts.views, ...h.views },
        }),
    );
  }
  // the updates short enough to show whole
  function measureClamps() {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    unclamped = [...document.querySelectorAll("[data-body]")]
      .filter((el) => el.scrollHeight <= (CLAMP + CLAMP_SLACK) * rem)
      .map((el) => el.dataset.body);
  }
  // a span link or a photo in an update, for Google Analytics; the update is the article the link is in
  const slugOf = (e) => e.currentTarget.closest("article")?.id;
  // an update's own page's back line goes back to where the reader came from on this site: "map" (the map, as they left
  // it) or "list" (the page of updates, where they were on it); null for a reader from anywhere else, who gets the first
  // page of updates
  let cameFrom = $state(null);
  function whereFrom() {
    if (history.length < 2) return null;
    let from;
    try {
      from = new URL(document.referrer);
    } catch {
      return null;
    }
    if (from.origin !== location.origin) return null;
    if (from.pathname === MAP) return "map";
    if (from.pathname === TRACKSIDE || from.pathname.startsWith(`${TRACKSIDE}page/`)) return "list";
    return null;
  }
  // a plain click goes back in history; a cmd-, ctrl-, shift- or middle-click follows the link
  // on a phone, a tapped photo opens full screen, with its update's other photos a swipe either side, in the order they
  // show (stopping at the first and last, no wrapping round); its X closes it, and so does Back, as opening it adds a
  // history entry. On a computer, or in an update with only one photo, a photo still links to the image itself
  let viewer = $state(null);
  function openViewer(e) {
    if (!matchMedia("(max-width: 760px)").matches) return;
    const imgs = [...e.currentTarget.closest("article").querySelectorAll(".update-photo")];
    // an update with just one photo skips the viewer: the tap opens the image itself
    if (imgs.length < 2) return;
    e.preventDefault();
    viewer = {
      photos: imgs.map((img) => ({ src: img.getAttribute("src"), alt: img.alt })),
      index: imgs.indexOf(e.currentTarget.querySelector("img")),
    };
    history.pushState({ viewer: true }, "");
  }
  const closeViewer = () => history.back();
  // the viewer's strip opens at the tapped photo
  const startAt = (el, index) => {
    el.scrollLeft = index * el.clientWidth;
  };
  // pinch to zoom a photo in the viewer (the page itself doesn't zoom, see .photo-strip); a zoomed photo pans with one
  // finger, and a swipe that starts with it already at its edge goes on to the next photo, which shows at its normal
  // size: a photo's zoom is undone as soon as it's swiped away
  function zoomable(strip) {
    let z = null, // the zoomed photo: its img, scale and offset from the centre of its slide
      pinch = null,
      pan = null;
    const here = () => Math.round(strip.scrollLeft / strip.clientWidth);
    const apply = () => (z.img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.scale})`);
    const reset = () => {
      if (z) z.img.style.transform = "";
      z = null;
    };
    // how far a zoomed photo can move each way and still fill its slide
    const reach = () => ({
      x: Math.max(0, (z.img.offsetWidth * z.scale - strip.clientWidth) / 2),
      y: Math.max(0, (z.img.offsetHeight * z.scale - strip.clientHeight) / 2),
    });
    const hold = () => {
      const r = reach();
      z.x = Math.min(r.x, Math.max(-r.x, z.x));
      z.y = Math.min(r.y, Math.max(-r.y, z.y));
    };
    // a touch point from the centre of the screen, and two fingers' spread and midpoint
    const fromCentre = (x, y) => ({ x: x - strip.clientWidth / 2, y: y - strip.clientHeight / 2 });
    const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const middle = (t) => fromCentre((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);

    function start(e) {
      const t = e.touches;
      if (t.length === 2) {
        e.preventDefault();
        const img = strip.children[here()]?.querySelector("img");
        if (!img) return;
        if (z?.img !== img) reset();
        z ??= { img, scale: 1, x: 0, y: 0 };
        pinch = { spread: spread(t), mid: middle(t), scale: z.scale, x: z.x, y: z.y };
        pan = null;
      } else if (t.length === 1 && z) pan = { x0: t[0].clientX, y0: t[0].clientY, x: z.x, y: z.y, mine: null };
    }
    function move(e) {
      const t = e.touches;
      if (pinch && t.length === 2) {
        e.preventDefault();
        const scale = Math.min(4, Math.max(1, (pinch.scale * spread(t)) / pinch.spread)),
          m = middle(t),
          k = scale / pinch.scale;
        // the point under the fingers stays under them
        Object.assign(z, { scale, x: m.x - (pinch.mid.x - pinch.x) * k, y: m.y - (pinch.mid.y - pinch.y) * k });
        hold();
        apply();
      } else if (pan && t.length === 1) {
        const dx = t[0].clientX - pan.x0,
          dy = t[0].clientY - pan.y0;
        // the first move decides: a sideways swipe with the photo already at that edge moves to the next photo
        if (pan.mine === null) {
          const r = reach();
          pan.mine = !(Math.abs(dx) > Math.abs(dy) && (dx < 0 ? z.x <= -r.x + 1 : z.x >= r.x - 1));
        }
        if (!pan.mine) return;
        e.preventDefault();
        Object.assign(z, { x: pan.x + dx, y: pan.y + dy });
        hold();
        apply();
      }
    }
    function end(e) {
      if (e.touches.length < 2) pinch = null;
      if (!e.touches.length) pan = null;
      if (z && z.scale <= 1.01) reset();
    }
    // swiped to another photo: the one left behind goes back to its normal size
    const scrolled = () => z && strip.children[here()] !== z.img.parentElement && reset();
    // Safari's own pinch, which would zoom the whole page
    const noGesture = (e) => e.preventDefault();
    strip.addEventListener("touchstart", start, { passive: false });
    strip.addEventListener("touchmove", move, { passive: false });
    strip.addEventListener("touchend", end);
    strip.addEventListener("touchcancel", end);
    strip.addEventListener("scroll", scrolled, { passive: true });
    strip.addEventListener("gesturestart", noGesture);
    return {
      destroy() {
        strip.removeEventListener("touchstart", start);
        strip.removeEventListener("touchmove", move);
        strip.removeEventListener("touchend", end);
        strip.removeEventListener("touchcancel", end);
        strip.removeEventListener("scroll", scrolled);
        strip.removeEventListener("gesturestart", noGesture);
      },
    };
  }
  // the page under the viewer doesn't scroll while it's open; Back closes it
  $effect(() => {
    if (!viewer) return;
    const root = document.documentElement,
      was = root.style.overflow;
    root.style.overflow = "hidden";
    const close = () => (viewer = null);
    addEventListener("popstate", close);
    return () => {
      root.style.overflow = was;
      removeEventListener("popstate", close);
    };
  });
  function goBack(e) {
    if (!cameFrom || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    history.back();
  }
  // an update's own page loads its thread as the reader nears it (a screen away), or straight away when they arrive at
  // #comments (a Comments button on a page of updates, or the progress card's)
  function lazyRemark42(el, n) {
    let done = null;
    const load = () => {
      observer.disconnect();
      done ??= remark42(el, n);
    };
    const observer = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && load(), {
      rootMargin: "100% 0px",
    });
    if (location.hash === "#comments") load();
    else observer.observe(el);
    return {
      destroy: () => {
        observer.disconnect();
        done?.destroy();
      },
    };
  }
  // a colour variable of the site's as written in app.css's :root rule: the page itself only reports the scheme it's in
  function rawVar(name, rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])) {
    for (const rule of rules) {
      if (rule.selectorText === ":root" && rule.style.getPropertyValue(name)) return rule.style.getPropertyValue(name);
      const inner = rule.cssRules && rawVar(name, [...rule.cssRules]);
      if (inner) return inner;
    }
  }
  // a colour of the site's (a variable in app.css) as "r, g, b", in the light or dark scheme: its light-dark() pair, as
  // the build writes it (var(--lightningcss-light,…)var(--lightningcss-dark,…)) or as app.css has it
  function siteRGB(el, name, scheme) {
    const raw = rawVar(name) ?? "",
      pair =
        raw.match(/--lightningcss-light,\s*([^)]+)\)\s*var\(--lightningcss-dark,\s*([^)]+)\)/) ??
        raw.match(/light-dark\(\s*([^,]+),\s*([^)]+)\)/),
      probe = document.createElement("span");
    probe.style.color = pair ? pair[scheme === "dark" ? 2 : 1] : `var(${name})`;
    el.append(probe);
    const rgb = getComputedStyle(probe).color.match(/\d+/g).slice(0, 3).join(", ");
    probe.remove();
    return rgb;
  }
  // Remark42's teal, in the site's link blues instead: its colour variables (custom-properties.css in Remark42), set on
  // the comment frame's root through custom_properties. Remark42 v1.19 reads the named ones (--link-color and the like),
  // in both themes; up to v1.18 links and the Send button used the numbered ones, and the named ones took only in the
  // light theme, since the dark theme set its own on the body
  function remarkColours(el, theme) {
    const link = siteRGB(el, "--link", theme),
      button = siteRGB(el, "--link", "light"),
      hover = siteRGB(el, "--accent", "light");
    return {
      "--color9": `rgb(${link})`,
      "--color29": `rgb(${link})`,
      "--color33": `rgb(${hover})`,
      "--color15": `rgb(${button})`,
      "--color47": `rgb(${link}, 0.4)`,
      "--color48": `rgb(${link}, 0.6)`,
      "--color40": `rgb(${hover}, 0.45)`,
      "--color43": `rgb(${hover}, 0.35)`,
      "--color42": `rgb(${hover}, 0.25)`,
      "--color3": `rgb(${hover}, 0.15)`,
      "--color4": `rgb(${hover}, 0.1)`,
      "--primary-color": link,
      "--primary-brighter-color": hover,
      "--primary-darker-color": button,
      "--link-color": link,
      "--link-hover-color": hover,
      "--verified-color": link,
      "--ghost-color": `${hover}, 0.45`,
      "--selection-color": `${hover}, 0.25`,
      "--highlight-color": `${hover}, 0.1`,
    };
  }
  // load Remark42 into the element for an update's thread: the thread is the update's own page (threadUrl()). Remark42
  // draws into the element with the id remark42 and reads window.remark_config, whichever way it starts: by itself
  // when its script first loads, or through createInstance() once it has (each time the comments open again)
  function remark42(el, n) {
    el.id = "remark42";
    const theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    window.remark_config = {
      host: REMARK42.host,
      site_id: REMARK42.site,
      url: threadUrl(n.slug),
      page_title: label(n),
      theme,
      custom_properties: remarkColours(el, theme),
      components: ["embed"],
      // no "Subscribe by RSS" link under the comment box
      show_rss_subscription: false,
      // oldest first, as giscus showed them, instead of Remark42's most recent activity first; a reader's own pick in the
      // sort menu still wins
      default_sort: "+time",
      // goes into the frame's address (comments.js); Remark42 v1.19 revalidates its widget files by ETag, so this needn't
      // change with them
      v: REMARK42.v,
    };
    if (window.REMARK42?.createInstance) window.REMARK42.createInstance(window.remark_config);
    else if (!document.querySelector(`script[src="${REMARK42.host}/web/embed.mjs"]`)) {
      const s = document.createElement("script");
      s.type = "module";
      s.src = `${REMARK42.host}/web/embed.mjs`;
      document.head.appendChild(s);
    }
    // closing the comments takes the newest instance down with them
    return { destroy: () => window.REMARK42?.destroy?.() };
  }
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={url} />
  <!-- the pages of updates (/trackside/page/N/) stay out of search results, but their links are still followed, so search
       engines find every update's own page through them. On the others, search engines may show the photos as large previews -->
  <meta name="robots" content={single || featured ? "max-image-preview:large" : "noindex, follow"} />
  <!-- every update as a feed, for feed readers and AI tools -->
  <link rel="alternate" type="application/atom+xml" title="Trackside" href="{TRACKSIDE}feed.xml" />
  <link rel="alternate" type="application/feed+json" title="Trackside" href="{TRACKSIDE}feed.json" />
  {#if single}<link rel="alternate" type="text/markdown" href="{TRACKSIDE}{single.slug}/index.md" />{/if}
  <meta property="og:site_name" content="Clayton Clipper Trackside" />
  <meta property="og:type" content={single ? "article" : "website"} />
  <meta property="og:title" content={single ? singleTitle : "Clayton Clipper Trackside"} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={url} />
  {#if single}
    <!-- an update's own page is an article, with its dates and author -->
    <meta property="article:published_time" content={published(single)} />
    <meta property="article:modified_time" content={modified(single)} />
    <meta property="article:author" content="{SITE}about/" />
  {/if}
  {#if image}
    <meta property="og:image" content={full(image.src)} />
    {#if image.caption}<meta property="og:image:alt" content={plainText(image.caption)} />{/if}
    <meta name="twitter:card" content="summary_large_image" />
  {:else}
    <meta name="twitter:card" content="summary" />
  {/if}
  <!-- what the page is, for search engines and AI tools: an update's own page is a blog post, with its dates and author; the
       first page of updates is the blog, and an older page a collection of its posts -->
  {#if single}{@html ldScript(blogPosting(single, singleTitle))}{:else}{@html ldScript(
      blogPage(shown, featured ? null : page, url, (n) => n.title || heading(n.time)),
    )}{/if}
</svelte:head>

<!-- update text with its links and bold, and its span numbers linked to the map, the first time each appears in an update
     (the giscus threads get no span links, and the headings stay plain) -->
{#snippet piece(p)}{#if p.href}<a class="text-(--link)" href={p.href}>{p.text}</a>{:else if p.span}<a
      class="text-(--link)"
      href="{MAP}?span={p.span}"
      onclick={(e) => track("span_link", { span: p.span, slug: slugOf(e) })}
      title="Zoom to span {p.span} on the map">{p.text}</a
    >{:else}{p.text}{/if}{/snippet}
{#snippet linked(pieces)}{#each pieces as p}{#if p.bold}<strong>{@render piece(p)}</strong>{:else}{@render piece(
        p,
      )}{/if}{/each}{/snippet}

<!-- a photo and its caption, under a note or among its further paragraphs -->
<!-- a read-only thread's comments, each with its author and date, its replies indented under it -->
<!-- an update's permalink: the share icon, a real link to the update's own page that copies its address when tapped -->
<!-- an update's heart, Instagram-style: tap to heart it, tap again to take it back, with its count; filled once hearted.
     A message under it for a moment when it didn't work -->
{#snippet heart(n)}{#if hearts.loaded}<span class="relative inline-flex items-center">
      <button
        class="heart-button flex items-center gap-1"
        class:hearted={hearts.mine[n.slug]}
        class:popped={popped === n.slug}
        type="button"
        aria-pressed={!!hearts.mine[n.slug]}
        aria-label={hearts.counts[n.slug] ? `Heart (${hearts.counts[n.slug]})` : "Heart"}
        title={hearts.mine[n.slug] ? "Take back your heart" : "Heart this update"}
        onclick={() => toggleHeart(n)}
        ><Icon kind={hearts.mine[n.slug] ? "heart-filled" : "heart"} />{#if hearts.counts[n.slug]}<span
            >{hearts.counts[n.slug]}</span
          >{/if}</button
      >{#if heartNote[n.slug]}<span class="heart-note absolute top-full right-0" role="status">{heartNote[n.slug]}</span
        >{/if}
    </span>{/if}{/snippet}
<!-- an update's readers: an eye and the count, once the service sends them and there's at least one -->
<!-- an update's comments: a full-width button on its own row above the actions, a link to the thread on the update's own
     page (on that page, a jump down to it); a quieter link on a read-only update; when comments are off, no button, and
     the bubble struck through in the actions row, which can't be pressed -->
{#snippet comments(n)}{#if n.comments === "off"}<span
      class="comments-off flex items-center gap-1"
      role="img"
      aria-label="Comments off"
      title="Comments off"><Icon kind="comment-off" /></span
    >{:else if single}<a
      class="comments-link flex items-center gap-1"
      href="{TRACKSIDE}{n.slug}/#comments"
      aria-label={commentsIconLabel(n)}
      title={commentsIconLabel(n)}
      onclick={() => {
        track("open_comments", { where: "trackside", slug: n.slug });
        read(n.slug);
      }}
      ><Icon kind="comment" />{#if commentCount(n)}<span>{commentCount(n)}</span>{/if}</a
    >{:else}<a
      class="{n.comments === 'readonly' ? 'comments-closed' : 'comments-button'} mt-3.5 flex items-center gap-1.5"
      href="{TRACKSIDE}{n.slug}/#comments"
      onclick={() => {
        track("open_comments", { where: "trackside", slug: n.slug });
        read(n.slug);
      }}
      ><Icon kind="comment" /><span>{commentsLabel(n)}</span>{#if n.comments === "readonly"}<span aria-hidden="true"
          >→</span
        >{/if}</a
    >{/if}{/snippet}
{#snippet views(n)}{#if hearts.views?.[n.slug]}<span
      class="view-count flex items-center gap-1"
      role="img"
      aria-label="Read by {hearts.views[n.slug]}"
      title="Readers"><Icon kind="eye" />{hearts.views[n.slug]}</span
    >{/if}{/snippet}
{#snippet permalink(n)}<a
    class="ml-auto shrink-0 p-1 text-(--mute) hover:text-(--accent)"
    href="{TRACKSIDE}{n.slug}/"
    title="Copy permalink"
    aria-label="Copy permalink"
    onclick={(e) => copyPermalink(e, n)}><Icon kind="share" /></a
  >{/snippet}
<!-- an update's gold date, with its time for a status update: the date never breaks, and when the time won't fit beside
     it, the time wraps onto a second line that .stamp clips away, so the date line never wraps -->
{#snippet stamp(n, withTime)}<time class="stamp" datetime={published(n)}
    ><span class="whitespace-nowrap">{dateOnly(n.time)}</span>{#if withTime}<span class="whitespace-nowrap"
        >{timeOnly(n.time)}</span
      >{/if}</time
  >{/snippet}
{#snippet frozenComments(list)}<ul class="frozen-list">
    {#each list as c}<li class="frozen-comment">
        <p class="frozen-meta"><strong>{c.name}</strong> · {heading(new Date(c.time))}</p>
        <div class="frozen-text">{@html c.html}</div>
        {#if c.replies.length}{@render frozenComments(c.replies)}{/if}
      </li>{/each}
  </ul>{/snippet}
{#snippet photo(p, plan)}
  <!-- its width and height (read from the file when the site is built) only give its shape, so the page doesn't jump as
       it loads; the CSS still fits it to the column. The main photo on an update's own page loads first, the rest lazily.
       One with no caption has an empty alt, and its link is hidden with it, so screen readers skip the photo instead of
       reading out the link's address -->
  {@const size = SIZES[p.src.split("/").pop()]}
  <figure class="mx-0 mt-2.5 mb-0">
    <a
      href={p.src}
      aria-hidden={p.caption ? undefined : "true"}
      tabindex={p.caption ? undefined : -1}
      onclick={(e) => {
        track("photo_open", { slug: slugOf(e) });
        read(slugOf(e));
        openViewer(e);
      }}
      ><img
        class="update-photo block h-auto w-full"
        src={p.src}
        alt={plainText(p.caption ?? "")}
        width={size?.[0]}
        height={size?.[1]}
        loading={single && p === image ? "eager" : "lazy"}
        fetchpriority={single && p === image ? "high" : undefined}
      /></a
    >
    {#if p.caption}<figcaption class="mt-1 mb-5 text-sm text-(--mute) italic">
        {@render linked(plan.get(p))}
      </figcaption>{/if}
  </figure>
{/snippet}

<!-- laid out like a README on GitHub: a heading per update, the note, its photo, its follow-ups as a list with code-style
     times, then its comments -->
<main class="page-column" class:wide={featured && !single}>
  <!-- a slim bar: the Clayton Clipper logo (to the map) and the page's name on the left, the site's two sections on the right,
       Trackside marked.
       It stays at the top of the screen while the updates scroll under it, clear of the iPhone's notch; its own top
       padding takes the place of the page's space above it, so it sits where it did before scrolling -->
  <header class="page-header">
    <a class="block leading-[0]" href={MAP}
      ><img class="h-10 w-auto logo" src="{MAP}images/logo.png" alt="Clayton Clipper" width="625" height="351" /></a
    >
    <!-- the page's name (to the top of Trackside): its main heading, except on an update's own page, where the update's
         title is the main heading -->
    <div class="wordmark">
      <svelte:element this={single ? "p" : "h1"} class="wordmark-word"
        ><a class="text-inherit no-underline" href={TRACKSIDE}>Trackside</a></svelte:element
      >
      <span class="wordmark-line">Surrey Langley SkyTrain</span>
    </div>
    <nav class="page-header-nav" aria-label="Sections">
      <a class="site-nav-link" href={MAP}>Map</a>
      <a class="site-nav-link" href={TRACKSIDE} aria-current={single ? "true" : "page"}>Updates</a>
    </nav>
  </header>
  <!-- on an update's own page, a way back to where the reader came from: the map, or the updates (also for a reader from
       elsewhere) -->
  <!-- on the featured updates (/trackside/), the progress card, with the velocity chart beside it on a computer -->
  {#if featured && !single}<ProgressRow />{/if}
  {#if single}<p class="back-row mt-4 mb-0">
      <a class="back-link" href={cameFrom === "map" ? MAP : TRACKSIDE} onclick={goBack}
        >‹ {cameFrom === "map" ? "Map" : "All updates"}</a
      >
    </p>{/if}
  {#each shown as n (n.slug)}
    {@const plan = linkPlan(n)}
    <!-- an update a link jumps to lands below the bar, not under it; each update is a card, with a gap above it, so
         the comments link reads as the end of its own update rather than the start of the next -->
    <article
      use:watchRead={n.slug}
      id={n.slug}
      class="update-card scroll-mt-[calc(var(--spacing)*19_+_env(safe-area-inset-top,0px))] mt-5"
    >
      <!-- a title links to the update's own page (as the permalink button at the foot of the card does), except on that
           page itself -->
      <!-- an update with a title leads with its date in gold (a post's date, a status update's date and time), then the
           title as its heading; one without is headed by its date and time alone, drawn the same small gold. Dates and
           times are <time> elements, so machines can read them too. An h1 on the update's own page, an h2 among the
           other updates -->
      {#if n.title}<p class="update-date flex items-center justify-between gap-2">
          {@render stamp(n, !n.post)}
        </p>
        <svelte:element this={single ? "h1" : "h2"} class="update-heading"
          >{#if single}{n.title}{:else}<a class="title-link" href="{TRACKSIDE}{n.slug}/">{n.title}</a
            >{/if}</svelte:element
        >
      {:else}<svelte:element
          this={single ? "h1" : "h2"}
          class="update-heading update-date flex items-center justify-between gap-2"
          >{@render stamp(n, true)}</svelte:element
        >{/if}
      <!-- on a page of updates, a long one is cut off with a fade, and Read more goes to its own page -->
      <div class="update-body" class:clamped={clamped(n)} data-body={n.slug}>
        <p class="m-0">{@render linked(plan.get(n))}</p>
        {#if n.photo}{@render photo(n.photo, plan)}{/if}
        {#each n.block as m}
          {#if m.photo}{@render photo(m.photo, plan)}{:else}<p class="m-0 mt-2.5">
              {@render linked(plan.get(m))}
            </p>{/if}
        {/each}
        {#if n.followUps.length}
          <h3 class="mt-3.5 mb-1 text-base font-bold">Follow-ups</h3>
          <ul class="mx-0 mt-0 mb-2 list-disc pl-5.5 [&>li+li]:mt-2.5">
            <!-- oldest first, in the order they happened (the card shows the newest first) -->
            {#each [...n.followUps].reverse() as m}<li>
                <code
                  class="rounded-md bg-[rgba(129,139,152,0.18)] px-[0.4em] py-[0.15em] font-[family-name:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-[85%]"
                  ><time datetime={isoBC(m.time)}>{followUpTime(m.time, n.time)}</time></code
                >
                {@render linked(plan.get(m))}
                {#if m.photo}{@render photo(m.photo, plan)}{/if}
                {#each m.block as b}
                  {#if b.photo}{@render photo(b.photo, plan)}{:else}<p class="m-0 mt-2.5">
                      {@render linked(plan.get(b))}
                    </p>{/if}
                {/each}
              </li>{/each}
          </ul>
        {/if}
      </div>
      {#if clamped(n)}<a class="read-more" href="{TRACKSIDE}{n.slug}/" onclick={() => read(n.slug)}>Read more →</a>{/if}
      <!-- every update's actions: on a page of updates, the comments button on its own row, then in one row that never
           wraps, the heart and the readers on the left (after the struck-through bubble when comments are off), the
           permalink on the right; on an update's own page, no button: the quiet comments link leads that row instead -->
      {#if n.comments !== "off" && !single}{@render comments(n)}{/if}
      <div class="update-footer {single ? 'mt-3.5' : 'mt-3'} flex items-center gap-1">
        {#if n.comments === "off" || single}{@render comments(n)}{/if}{@render heart(n)}{@render views(n)}
        {@render permalink(n)}
      </div>
    </article>
    <!-- on an update's own page, its comments, always shown, at #comments (clear of the bar at the top), below the card
         rather than inside it, so the thread has the page's full width: the thread (Remark42), or for a read-only one, its
         comments as they were when the site was built -->
    {#if single}<section
        id="comments"
        class="comments-section scroll-mt-[calc(var(--spacing)*19_+_env(safe-area-inset-top,0px))]"
      >
        {#if n.comments === "readonly"}
          {#if frozen[n.slug]?.comments.length}{@render frozenComments(frozen[n.slug].comments)}
            <p class="frozen-note mt-2">Comments are closed.</p>
          {:else}<p class="frozen-note">No comments.</p>
            <p class="frozen-note mt-2">Comments are closed.</p>{/if}
        {:else if n.comments === "off"}<p class="frozen-note">Comments are off for this update.</p>
        {:else}<div use:lazyRemark42={n}></div>{/if}
      </section>{/if}
  {/each}
  <!-- numbered pages, newest first: Previous (newer) and Next (older) around the page numbers, with the current page
       highlighted. The first and last pages and the ones either side of the current page are always shown, and a longer
       run is collapsed to an ellipsis. Links to the prerendered pages, so search engines follow them too. On a phone,
       Previous and Next shrink to their arrows. -->
  <!-- on /trackside/, after the last featured update, a button on to page 2 of every update (page 1 is the newest 10 the
       reader has just seen, one Previous away) -->
  {#if featured}
    {#if pages > 1}<p class="mt-6 mb-0 flex justify-center">
        <a class="pager-link" href={pageUrl(2)}>Every update, page by page ›</a>
      </p>{/if}
  {:else if !single && pages > 1}
    <nav class="mx-auto mt-6 flex w-fit items-center gap-1" aria-label="Pages of updates">
      {#if page > 1}<a class="page-step" href={pageUrl(page - 1)} rel="prev" aria-label="Previous page"
          >‹ <span class="phone:hidden">Previous</span></a
        >{:else}<span class="page-step page-off" aria-disabled="true">‹ <span class="phone:hidden">Previous</span></span
        >{/if}
      {#each pageItems as p, i (i)}
        {#if p === "gap"}<span class="page-gap">…</span>
        {:else if p === page}<span class="page-num page-current" aria-current="page">{p}</span>
        {:else}<a class="page-num" href={pageUrl(p)} aria-label="Page {p}">{p}</a>{/if}
      {/each}
      {#if page < pages}<a class="page-step" href={pageUrl(page + 1)} rel="next" aria-label="Next page"
          ><span class="phone:hidden">Next</span> ›</a
        >{:else}<span class="page-step page-off" aria-disabled="true"><span class="phone:hidden">Next</span> ›</span
        >{/if}
    </nav>
  {/if}
  <!-- the footer, at the very bottom of every Trackside page: who's behind this, and links to the About and Privacy pages;
       small and muted, centred under a thin line, with the links on their own line -->
  <footer class="page-footer">
    <p class="mx-0 mt-0 mb-1">A hobby project by Mike, not affiliated with TransLink.</p>
    <a class="text-(--link)" href="{MAP}about/">About this site</a>
    ·
    <a class="text-(--link)" href="{MAP}privacy/">Privacy</a>
  </footer>
  {#if copied}<div
      class="fixed inset-x-0 bottom-5 z-20 mx-auto w-fit rounded-md bg-(--ink) px-3 py-2 text-sm text-(--panel) shadow-card"
      role="status"
      aria-live="polite"
    >
      Permalink copied
    </div>{/if}
</main>
<!-- the phone photo viewer (see openViewer): the update's photos side by side, one screen each, snapping into place -->
{#if viewer}
  <div class="photo-viewer fixed inset-0 flex" role="dialog" aria-modal="true" aria-label="Photos">
    <!-- an X in the top right corner to close it (clear of the iPhone's notch), the only way to close it besides Back -->
    <button
      class="photo-close absolute right-3 top-[calc(var(--spacing)*3_+_env(safe-area-inset-top,0px))] flex"
      type="button"
      aria-label="Close"
      title="Close"
      onclick={closeViewer}><Icon kind="close" /></button
    >
    <div class="photo-strip flex w-full" use:startAt={viewer.index} use:zoomable>
      {#each viewer.photos as p}<div class="photo-slide flex items-center justify-center">
          <!-- a tap on the photo opens the image itself, as it did before the viewer -->
          <a class="contents" href={p.src} aria-hidden={p.alt ? undefined : "true"} tabindex={p.alt ? undefined : -1}
            ><img class="photo-full" src={p.src} alt={p.alt} /></a
          >
        </div>{/each}
    </div>
  </div>
{/if}

<style>
  @reference "../src/app.css";

  /* with the progress cards at the top (/trackside/), a wide screen has two columns: the updates on the left, under the progress
     card and the velocity chart, and the span's and the stage's cards on the right (ProgressRow.svelte, SpanProgress.svelte) */
  .page-column.wide {
    @apply lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:gap-x-4 xl:grid-cols-[minmax(0,1fr)_26rem];
  }
  .wide > .page-header,
  .wide > .page-footer {
    @apply lg:col-span-full;
  }
  /* an update, raised on its own card so one update doesn't run into the next */
  .update-card {
    @apply rounded-xl border border-(--line) bg-(--panel) p-4.5 shadow-card phone:px-3.5;
  }
  /* an update's own page's way back, over its card: a small text link */
  .back-link {
    @apply text-sm font-semibold text-(--link) no-underline hover:underline;
  }
  /* ?embed (trackside/index.html): the page in the Leash Log's preview, which has its own banners: no header, no way back
     and no footer, and the update flat on the page rather than raised on a card */
  :global(html.embedded) .page-header,
  :global(html.embedded) .back-row,
  :global(html.embedded) .page-footer {
    @apply hidden;
  }
  /* the footer, at the very bottom of every Trackside page: small and muted, centred under a thin line */
  .page-footer {
    @apply mt-10 border-t border-(--line) pt-3.5 pb-1 text-center text-xs text-(--mute);
  }
  :global(html.embedded) .update-card {
    @apply mt-0 rounded-none border-0 bg-transparent p-0 shadow-none;
  }
  /* ?embed: the preview is narrow, so the page's sides take a third of their usual space */
  :global(html.embedded) .page-column {
    @apply px-1.5;
  }
  /* an update's heading: its title */
  .update-heading {
    @apply m-0 mb-2 text-xl leading-tight font-bold;
  }
  /* a title's link to its update's own page: drawn like the heading, underlined on hover */
  .title-link {
    @apply text-inherit no-underline hover:underline;
  }
  /* a date in gold: a post's, over its title, and a status update's heading, which is its date and time */
  .update-date {
    @apply m-0 mb-1 text-sm font-bold tracking-wide text-(--date) uppercase;
  }
  /* a gold date line: one line high, so a time that wraps to a second line is cut off rather than shown (see stamp) */
  .stamp {
    @apply flex min-w-0 flex-1 flex-wrap overflow-hidden;
    column-gap: 0.3em; /* about a space */
    height: 1lh;
  }
  /* the actions' row, under a thin line at the foot of the card */
  .update-footer {
    @apply border-t border-(--line) pt-3;
  }
  /* an update's comments button, full width above its actions: outlined in the link colour, to invite a comment */
  .comments-button {
    @apply justify-center rounded-full border-2 border-(--link) px-4 py-1.5 text-sm font-semibold text-(--link) no-underline hover:bg-(--button-bg);
  }
  /* on an update's own page, its comments link, beside its heart: the same quiet icon and count, in the accent colour on
     hover */
  .comments-link {
    @apply rounded-md p-1 text-sm font-semibold text-(--mute) no-underline hover:text-(--accent);
  }
  /* a read-only update's comments: a quiet link to read them, in the accent colour on hover */
  .comments-closed {
    @apply text-sm font-semibold text-(--mute) no-underline hover:text-(--accent);
  }
  /* an update's body on a page of updates: cut off when it's long, fading into the card */
  .update-body {
    @apply relative;
  }
  .clamped {
    @apply max-h-128 overflow-hidden;
  }
  .clamped::after {
    content: "";
    @apply pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-b from-transparent to-(--panel);
  }
  /* the link to a cut-off update's own page */
  .read-more {
    @apply mt-2 inline-block text-sm font-bold text-(--link);
  }
  /* an update's own page's comments, below its card: the thread, or a read-only one's comments as they were when the site
     was built */
  .comments-section {
    @apply mt-5;
  }
  /* its list of comments; a reply's list is indented under its comment, with a line down its left */
  .frozen-list {
    @apply m-0 list-none p-0;
  }
  .frozen-list .frozen-list {
    @apply mt-2 ml-1 border-l-2 border-(--line) pl-3;
  }
  .frozen-comment {
    @apply mb-3;
  }
  /* a comment's author and date */
  .frozen-meta {
    @apply m-0 text-sm text-(--mute);
  }
  /* a comment's text: Remark42's HTML, its paragraphs spaced like an update's */
  .frozen-text :global(p) {
    @apply mt-1 mb-0;
  }
  .frozen-text :global(a) {
    @apply text-(--link);
  }
  /* "Comments are closed." and "No comments." */
  .frozen-note {
    @apply m-0 text-sm text-(--mute) italic;
  }
  /* the comments of an update whose comments are off: the struck-through bubble, greyed out, and it can't be pressed */
  .comments-off {
    @apply cursor-not-allowed p-1 text-(--mute) opacity-60;
  }
  /* Previous and Next at the ends of the page numbers: outlined buttons, in GitHub's colours */
  .page-step {
    @apply inline-flex min-h-9 items-center gap-1 rounded-md border border-(--button-line) bg-(--pager-knob) px-3 text-sm font-semibold text-(--button-ink) no-underline phone:min-h-11 phone:px-4;
  }
  /* Previous on the first page, Next on the last: flat and faded */
  .page-off {
    @apply cursor-default border-transparent bg-transparent font-normal text-(--pager-flat-ink);
  }
  /* a page number: square, outlined on hover */
  .page-num {
    @apply inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-transparent text-sm text-(--button-ink) no-underline phone:min-h-11 phone:min-w-11;
  }
  a.page-num:hover {
    @apply border-(--button-line);
  }
  /* the page you're on */
  .page-current {
    @apply border-(--button-line) bg-(--button-bg) font-semibold;
  }
  /* the ellipsis for a run of pages left out */
  .page-gap {
    @apply px-1 text-sm text-(--pager-flat-ink);
  }
  /* an update's heart: a quiet icon with its count, which turns the heart colour once hearted (and on hover); the date
     line's gold capitals don't carry over to the count */
  .heart-button {
    @apply cursor-pointer rounded-md border-0 bg-transparent p-1 text-sm font-semibold tracking-normal text-(--mute) normal-case hover:text-(--heart);
  }
  .hearted {
    @apply text-(--heart);
  }
  /* a heart just tapped on pops, unless the reader would rather things didn't move */
  .popped :global(svg) {
    animation: heart-pop 0.3s ease-out;
  }
  @keyframes heart-pop {
    50% {
      transform: scale(1.3);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .popped :global(svg) {
      animation: none;
    }
  }
  /* an update's readers, beside its heart: quiet, like the heart's count; the date line's caps and spacing undone */
  .view-count {
    @apply p-1 text-sm font-semibold tracking-normal text-(--mute) normal-case;
  }
  /* the message under a heart that didn't work: small, on the card's panel, over whatever's below */
  .heart-note {
    @apply z-10 mt-1 w-max max-w-60 rounded-md border border-(--line) bg-(--panel) px-2 py-1 text-xs font-normal tracking-normal text-(--ink) normal-case shadow-card;
  }
  /* an update's photo, with rounded corners */
  .update-photo {
    @apply rounded-md;
  }
  /* the phone photo viewer: on black, over everything */
  .photo-viewer {
    @apply z-50 bg-(--photo-shade);
  }
  /* its photos in a row that swipes sideways a whole photo at a time, without a scroll bar */
  .photo-strip {
    @apply snap-x snap-mandatory overflow-x-auto overscroll-contain;
    scrollbar-width: none;
    /* sideways swipes only: no pinching the whole page, as each photo zooms on its own (zoomable) */
    touch-action: pan-x;
  }
  /* each photo a screen wide, centred and fitted whole, and kept to its own screen when zoomed */
  .photo-slide {
    @apply h-full w-full flex-none snap-center overflow-hidden;
  }
  /* the viewer's close button: a white X on a dark circle, over the photo */
  .photo-close {
    @apply z-10 rounded-full bg-(--map-shade)/70 p-2.5 text-(--on-map);
  }
  .photo-full {
    @apply max-h-full max-w-full object-contain;
  }
</style>
