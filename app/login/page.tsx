import Link from "next/link";
import { signIn, signUp } from "@/app/actions";
import { SignUpForm } from "@/components/account-forms";
import { LoginForm } from "@/components/forms";
import { HeartLine, Words } from "@/components/splash";
import { Card, CheckIcon, titleClass } from "@/components/ui";
import { cleanInviteCode, familyForCode } from "@/lib/family";

// The front door: proxy.ts sends every signed-out visitor here.
// Phones: short intro, then the form (above the fold), then the example board.
// Desktop (lg+): intro and example board on the left, the sign-in card on the right.
// Entrance (DESIGN.md, Motion, "Login entrance"): the headline rises word by word, a heartbeat
// line draws under it and uncovers the intro line, the cards fade up, and the example week fills in. All of it waits for the launch moment
// (var(--launch), see globals.css) when that is playing.
const HEADLINE = "Health, done together";
const HEART_AT = 450; // ms: when the heartbeat line starts drawing, after the headline
const after = (ms: number) => ({ animationDelay: `calc(var(--launch) + ${ms}ms)` });

// ?mode=signup shows "Create an account" instead of "Sign in". ?code=ABCD2345 (from an invite
// link, /join/<code>) names the family at the top of the card and is carried through sign-in or
// sign-up, so the person lands on setup with the family already filled in.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; code?: string }>;
}) {
  const params = await searchParams;
  const signingUp = params.mode === "signup";
  const code = cleanInviteCode(params.code ?? "") ?? undefined;
  const invitedTo = code ? await familyForCode(code).catch(() => null) : null;
  const q = (mode?: string) => {
    const p = new URLSearchParams();
    if (mode) p.set("mode", mode);
    if (invitedTo && code) p.set("code", code);
    const s = p.toString();
    return s ? `/login?${s}` : "/login";
  };
  return (
    <div className="mx-auto grid max-w-4xl gap-5 sm:py-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_auto] lg:min-h-[calc(100dvh-12rem)] lg:content-center lg:gap-x-14 lg:gap-y-8 lg:py-6">
      <div className="lg:col-start-1 lg:row-start-1">
        <h1
          aria-label={HEADLINE}
          className="font-display text-[2.25rem] leading-[1.08] text-balance sm:text-[2.75rem] lg:text-[3.25rem]"
        >
          <span aria-hidden>
            <Words text={HEADLINE} step={70} afterLaunch />
          </span>
        </h1>
        {/* The family's heartbeat (the Family pulse from Today, in small) reveals the intro line.
            The line is exactly as wide as the sentence. It draws left to right with a dot at its
            head, and the sentence under it is uncovered at the same speed, so the dot seems to
            write it. The dot stops at the end and keeps breathing. */}
        <div className="relative mt-2 w-fit max-w-full lg:mt-3">
          <div aria-hidden className="relative h-7 lg:h-9">
            <div style={after(HEART_AT)} className="pulse-draw h-full w-full">
              <HeartLine beats={[62, 150, 238]} width={300} height={28} base={19} rise={15} dip={7} stretch className="block h-full w-full overflow-visible" />
            </div>
            <span style={after(HEART_AT)} className="head-run absolute inset-0">
              <span className="absolute top-[67.9%] left-full h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-heart">
                <span className="pulse-ping absolute inset-0 rounded-full bg-heart" />
              </span>
            </span>
          </div>
          <p style={after(HEART_AT)} className="pulse-draw mt-1.5 max-w-[60ch] text-sm text-muted text-pretty sm:text-base">
            See the whole family&apos;s progress on one board.
          </p>
        </div>
      </div>

      <div style={after(260)} className="rise relative isolate lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
        <Crown />
        <Card>
          {invitedTo && (
            <p className="mb-4 rounded-xl bg-success-100 px-3 py-2.5 text-sm text-success-700 text-pretty">
              You&apos;re invited to <span className="font-semibold">{invitedTo.name}</span>.{" "}
              {signingUp ? "Create an account to join." : "Sign in or create an account to join."}
            </p>
          )}
          {signingUp ? (
            <div key="signup" className="rise">
              <h2 className={titleClass}>Create an account</h2>
              <p className="mt-1 mb-4 text-sm text-muted text-pretty">
                Then start a family, or join one with an invite.
              </p>
              <SignUpForm action={signUp} code={invitedTo ? code : undefined} />
              <p className="mt-4 text-center text-sm text-muted">
                Already have an account?{" "}
                <Link href={q()} className="font-medium text-foreground underline underline-offset-4">
                  Sign in
                </Link>
              </p>
            </div>
          ) : (
            <div key="signin" className="rise">
              <h2 className={titleClass}>Sign in</h2>
              <p className="mt-1 mb-4 text-sm text-muted text-pretty">
                Use the email and password from your family account.
              </p>
              <LoginForm action={signIn} code={invitedTo ? code : undefined} />
              <p className="mt-4 flex flex-col items-center gap-1 text-center text-sm text-muted">
                <span>
                  New here?{" "}
                  <Link href={q("signup")} className="font-medium text-foreground underline underline-offset-4">
                    Create an account
                  </Link>
                </span>
                <Link href="/forgot" className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:text-foreground hover:underline">
                  Forgot your password?
                </Link>
              </p>
            </div>
          )}
        </Card>
      </div>

      <div style={after(480)} className="rise mt-3 lg:col-start-1 lg:row-start-2 lg:mt-0">
        <ExampleBoard />
      </div>
    </div>
  );
}

// A crown, in the Leaderboard's gold, floats down like a feather and comes to rest around the
// sign-in card's top right corner: a hint that there are rankings inside. Decorative only.
//
// "Around" is done with two drawings that move together. The back wall of the crown sits
// behind the card and the front band sits in front of it, so the card's corner pokes up
// through the ring. When it lands it gives a small hop and throws a few specks (a cheer).
const CROWN_AT = 900; // ms: when the crown starts to fall
const CROWN_LANDS = CROWN_AT + 2160; // it touches the corner 90% of the way through 2400ms
const CROWN_BOX = "pointer-events-none absolute -top-[4.5px] -right-[8px]";
const CHEER = [
  // angle from straight up (clockwise), how far it flies, color
  [-78, 26, "#d9b23c"],
  [-54, 36, "var(--heart)"],
  [-31, 42, "#d9b23c"],
  [-10, 46, "var(--color-success-600)"],
  [10, 40, "#d9b23c"],
  [27, 34, "var(--heart)"],
  [45, 23, "#d9b23c"],
  [68, 17, "var(--color-success-600)"],
] as const;

function Crown() {
  const svg = "crown-land block h-[29px] w-[44px] overflow-visible";
  return (
    <span aria-hidden>
      <span className={`${CROWN_BOX} -z-10`}>
        <svg viewBox="0 3 50 33" style={after(CROWN_AT)} className={svg}>
          {/* The far side of the ring, seen from a little above. */}
          <path d="M4 17 Q25 4 46 17 L44 27 Q25 20 6 27 Z" fill="#a8811f" stroke="#8f6d18" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </span>
      <span className={`${CROWN_BOX} z-10`}>
        <svg viewBox="0 3 50 33" style={after(CROWN_AT)} className={svg}>
          <path d="M6 27 L3 11 L15 21 L25 6 L35 21 L47 11 L44 27 Q25 35 6 27 Z" fill="#d9b23c" stroke="#b8922a" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="3" cy="11" r="2.2" fill="#d9b23c" />
          <circle cx="25" cy="6" r="2.2" fill="#d9b23c" />
          <circle cx="47" cy="11" r="2.2" fill="#d9b23c" />
        </svg>
      </span>
      <span className="cheer pointer-events-none absolute top-[6px] right-[6px] z-10 h-0 w-0">
        {CHEER.map(([a, d, color], i) => (
          <span
            key={a}
            className="absolute -top-[3px] -left-[3px] h-1.5 w-1.5 rounded-full"
            style={{ "--a": `${a}deg`, "--d": `${d}px`, background: color, ...after(CROWN_LANDS + (i % 3) * 40) } as React.CSSProperties}
          />
        ))}
      </span>
    </span>
  );
}

// Decorative only: a made-up week in the app's own day-dot style. No real data.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TODAY = 4; // Thursday
// Goal name, then one column per day. Narrower day columns on phones so it fits at 390px,
// with the fifth (TODAY) column a little wider so the "Today" label fits.
const COLS =
  "grid grid-cols-[minmax(0,1fr)_repeat(4,1.75rem)_2.5rem_repeat(2,1.75rem)] items-center gap-x-1 sm:grid-cols-[minmax(0,1fr)_repeat(7,2.25rem)]";

type Mark = "done" | "missed" | "today" | "upcoming" | "checking";
const d: Mark = "done";
const m: Mark = "missed";
const t: Mark = "today";
const u: Mark = "upcoming";
const c: Mark = "checking"; // a "today" ring that gets checked while you watch

const ROWS: { label: string; marks: Mark[] }[] = [
  { label: "Walk 30 min", marks: [d, d, m, d, d, u, u] },
  { label: "Weigh-in", marks: [d, d, d, d, c, u, u] },
  { label: "Take meds", marks: [d, d, d, d, d, u, u] },
  { label: "Drink water", marks: [m, d, d, m, t, u, u] },
];

const BOARD_START = 800; // ms after the page starts: the card has risen by then
const CHECK_AT = BOARD_START + 1300; // the "checking" ring gets its check

function ExampleBoard() {
  return (
    <div aria-hidden className="select-none">
      <Card>
        <p className={`${titleClass} mb-3`}>This week</p>
        <div className={`${COLS} pb-1.5`}>
          <span />
          {WEEKDAYS.map((day, i) => (
            <span
              key={day}
              className={`text-center text-xs ${i === TODAY ? "font-semibold text-foreground" : "text-muted"}`}
            >
              {i === TODAY ? "Today" : day}
            </span>
          ))}
        </div>
        <ul className="divide-y divide-divider">
          {ROWS.map((row, r) => (
            <li key={row.label} className={`${COLS} min-h-11`}>
              <span className="min-w-0 truncate text-sm font-medium">{row.label}</span>
              {row.marks.map((mark, i) => (
                <span key={i} className="flex justify-center">
                  {/* The week fills in left to right, a beat per day. */}
                  <Dot mark={mark} delay={BOARD_START + i * 80 + r * 35} />
                </span>
              ))}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-divider pt-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Dot mark="done" /> Done
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Dot mark="today" /> Today, not yet
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Dot mark="missed" /> Missed
          </span>
        </div>
      </Card>
    </div>
  );
}

// Same marks as DayDots on Today (app/(today)/page.tsx).
// With a `delay` (the example week) done and missed marks pop in; the legend's stay still.
function Dot({ mark, delay }: { mark: Mark; delay?: number }) {
  const pop = delay === undefined ? "" : "dot-in";
  const style = delay === undefined ? undefined : after(delay);
  const done = "flex h-6 w-6 items-center justify-center rounded-full bg-success-600 text-white";
  return (
    <span className="relative flex h-6 w-6 items-center justify-center">
      {mark === "done" ? (
        <span style={style} className={`${done} ${pop}`}>
          <CheckIcon className="h-3.5 w-3.5" />
        </span>
      ) : mark === "today" ? (
        <span className="h-6 w-6 rounded-full border-2 border-accent-700" />
      ) : mark === "checking" ? (
        <>
          <span className="h-6 w-6 rounded-full border-2 border-accent-700" />
          <span style={after(CHECK_AT)} className={`demo-check absolute inset-0 ${done}`}>
            <CheckIcon className="h-3.5 w-3.5" />
          </span>
        </>
      ) : mark === "missed" ? (
        <span style={style} className={`h-2 w-2 rounded-full bg-faint ${pop}`} />
      ) : (
        <span className="h-6 w-6 rounded-full border border-dashed border-upcoming" />
      )}
    </span>
  );
}
