"use client";

import { useEffect } from "react";
import { HI } from "@/lib/i18n/hi";

const ATTRS = ["placeholder", "title", "aria-label"];
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

function translateText(node: Text) {
  const raw = node.nodeValue ?? "";
  const key = norm(raw);
  if (!key) return;
  const hi = HI[key];
  if (hi && hi !== key) {
    const lead = raw.match(/^\s*/)?.[0] ?? "";
    const trail = raw.match(/\s*$/)?.[0] ?? "";
    node.nodeValue = lead + hi + trail;
  }
}

function skip(el: Element | null) {
  return !el || el.closest("[data-no-translate], script, style, textarea, code, pre") !== null;
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (!skip(root.parentElement)) translateText(root as Text);
    return;
  }
  if (!(root instanceof Element) || skip(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = walker.nextNode())) if (!skip(n.parentElement)) translateText(n as Text);
  for (const el of [root, ...root.querySelectorAll("[placeholder],[title],[aria-label]")]) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && HI[norm(v)] && HI[norm(v)] !== v) el.setAttribute(a, HI[norm(v)]);
    }
  }
}

/**
 * Hindi UI: translates every on-screen English phrase that has a dictionary entry (text,
 * placeholders, titles, aria-labels), including content React renders later (toasts, errors,
 * refreshed lists). Patient-entered data and printed documents are left untouched.
 */
export function HindiTranslator() {
  useEffect(() => {
    document.documentElement.lang = "hi";
    translateTree(document.body);
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "characterData") translateTree(m.target);
        else if (m.type === "attributes" && m.target instanceof Element && !skip(m.target)) {
          const v = m.target.getAttribute(m.attributeName!);
          if (v && HI[norm(v)] && HI[norm(v)] !== v) m.target.setAttribute(m.attributeName!, HI[norm(v)]);
        } else m.addedNodes.forEach(translateTree);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => obs.disconnect();
  }, []);
  return null;
}
