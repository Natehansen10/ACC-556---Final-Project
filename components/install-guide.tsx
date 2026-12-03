"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// "Put it on your home screen": a small card on Today for anyone using the app in a phone's
// browser. On iPhone and iPad there is no install button a web page can press, so the card
// opens a three-step guide. On Android (and desktop Chrome) the browser offers an install
// prompt, and the card's button opens it. Already installed (opened from the home screen):
// nothing shows. "Not now" hides it on this device for 14 days.

const DISMISS_KEY = "fht-install-dismissed";
const HIDE_DAYS = 14;

type Mode = "server" | "hidden" | "ios" | "other";

// The install prompt Chromium browsers hand to the page (not in the TypeScript DOM types).
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function readMode(): Mode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "hidden";
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    if (Date.now() - at < HIDE_DAYS * 86_400_000) return "hidden";
  } catch {
    // Storage blocked (private mode): just show the card.
  }
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, so a Mac with a touch screen is an iPad.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "other";
}

const noSubscribe = () => () => {};

export function InstallGuide() {
  const mode = useSyncExternalStore(noSubscribe, readMode, () => "server" as Mode);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [gone, setGone] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the browser's own mini bar away; our button opens the prompt
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setGone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // iPhone: always offer the guide. Elsewhere: only once the browser says it can install.
  if (gone || mode === "server" || mode === "hidden" || (mode === "other" && !prompt)) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Not saved: the card simply comes back next visit.
    }
    setGone(true);
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setGone(true);
  }

  return (
    <>
      <div className="rise flex items-center gap-3 rounded-[24px] border border-divider bg-surface p-3 pl-4">
        <AppTile />
        <p className="min-w-0 flex-1 text-sm text-pretty">
          <span className="block font-semibold">Put it on your home screen</span>
          <span className="block text-muted">Opens like an app, one tap away.</span>
        </p>
        <div className="flex shrink-0 flex-col items-end gap-0.5 sm:flex-row sm:items-center sm:gap-1">
          <button
            type="button"
            onClick={() => (mode === "ios" ? sheet.current?.showModal() : install())}
            className="press inline-flex min-h-11 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background"
          >
            {mode === "ios" ? "Show me" : "Install"}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="press inline-flex min-h-9 items-center rounded-full px-3 text-sm text-muted hover:bg-accent-100"
          >
            Not now
          </button>
        </div>
      </div>

      {mode === "ios" && (
        <dialog
          ref={sheet}
          aria-labelledby="install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) sheet.current?.close();
          }}
          className="sheet-in m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-[28px] bg-background p-0 text-foreground backdrop:bg-black/45 sm:m-auto sm:max-w-md sm:rounded-[28px]"
        >
          <div className="flex flex-col gap-4 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-5">
            <span aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-divider sm:hidden" />
            <div className="flex items-center gap-3">
              <AppTile />
              <h2 id="install-title" className="min-w-0 flex-1 font-display text-xl leading-6 text-balance">
                Add Family Health to your home screen
              </h2>
            </div>
            <ol className="flex flex-col gap-3">
              <Step n={1} delay={80} art={<ShareArt />}>
                Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar. On newer iPhones, tap{" "}
                <strong>&bull;&bull;&bull;</strong> first, then <strong>Share</strong>.
              </Step>
              <Step n={2} delay={200} art={<MenuArt />}>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </Step>
              <Step n={3} delay={320} art={<AddArt />}>
                Tap <strong>Add</strong>. The icon lands on your home screen. Open the app from there from now on.
              </Step>
            </ol>
            <p className="text-sm text-muted text-pretty">
              Using Chrome on iPhone? Tap Share at the top right, then Add to Home Screen.
            </p>
            <button
              type="button"
              onClick={() => sheet.current?.close()}
              className="press inline-flex min-h-11 items-center justify-center rounded-full bg-foreground px-4 text-sm font-semibold text-background"
            >
              Got it
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

function Step({ n, delay, art, children }: { n: number; delay: number; art: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="rise flex items-center gap-3 rounded-2xl border border-divider bg-surface p-3" style={{ animationDelay: `${delay}ms` }}>
      <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-semibold tabular-nums">
        {n}
      </span>
      <p className="min-w-0 flex-1 text-sm text-pretty">{children}</p>
      <span aria-hidden className="flex h-12 w-16 shrink-0 items-center justify-center">
        {art}
      </span>
    </li>
  );
}

// The app's own icon, small.
function AppTile() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[10px] border border-divider" />
  );
}

// Step art: Safari's share symbol, nudging up like a tap.
function ShareArt() {
  return (
    <svg viewBox="0 0 24 24" className="install-nudge h-8 w-8 text-[#0a84ff]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}

// Step art: the share sheet row, with its plus-in-a-square icon.
function MenuArt() {
  return (
    <span className="install-glow flex w-16 items-center gap-1 rounded-lg border border-divider bg-background px-1.5 py-1 text-[9px] leading-tight font-medium">
      <span className="min-w-0 flex-1">Add to Home Screen</span>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    </span>
  );
}

// Step art: the blue "Add" in the top corner of the sheet.
function AddArt() {
  return <span className="install-nudge text-base font-semibold text-[#0a84ff]">Add</span>;
}
