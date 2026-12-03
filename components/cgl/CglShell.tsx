"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FlaskConical,
  House,
  Menu,
  Radio,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CGL_SUMMER_SWING_PATH, CGL_SUMMER_SWING_STANDINGS } from "@/lib/cgl-summer-swing";

import styles from "./CglShell.module.css";

const primaryLinks = [
  { href: "/cgl", label: "Season 1" },
  { href: "/cgl/memberships", label: "Memberships" },
  { href: "/cgl/calendar", label: "Calendar" },
  { href: "/cgl/competition", label: "Competition" },
  { href: "/cgl/leaderboard", label: "Leaderboards" },
  { href: "/cgl/players", label: "Players" },
  { href: "/cgl/prizes", label: "Prizes" },
];
const summerLinks = [
  { href: "/cgl", label: "Summer Swing" },
  { href: CGL_SUMMER_SWING_STANDINGS, match: "/cgl/live", label: "Leaderboards" },
  { href: "/cgl/season-1", label: "Season 1" },
  ...primaryLinks.filter((link) => !["/cgl", "/cgl/leaderboard", "/cgl/competition"].includes(link.href)),
];

const supportLinks = [
  { href: "/cgl/how-it-works", label: "How it works" },
  { href: "/cgl/rules", label: "Rules & handicaps" },
  { href: "/cgl/faq", label: "FAQs" },
  { href: "/cgl/archive", label: "Results archive" },
];

function isActive(pathname: string, href: string) {
  if (href === "/cgl") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function CglShell({
  children,
  oneOffSalesOpen = false,
  featuredSummerSwing = false,
}: {
  children: ReactNode;
  oneOffSalesOpen?: boolean;
  featuredSummerSwing?: boolean;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hash = window.location.hash;
    if (pathname === "/cgl" && ["#register", "#live", "#watch", "#format"].includes(hash)) {
      window.location.replace(`/cgs${hash}`);
    }
  }, [pathname]);
  const seasonOnePreview = pathname.startsWith("/cgl/preview/season-1");
  const summerPage = pathname === CGL_SUMMER_SWING_PATH || (featuredSummerSwing && ["/cgl", "/cgl/competition", "/cgl/live"].includes(pathname));
  const showMembershipNotice = !summerPage && !["/cgl/season-1", "/cgl/memberships", "/cgl/join"].includes(pathname);
  const legacyPreview =
    pathname.startsWith("/cgl/preview") ||
    pathname.startsWith("/cgl/rounds/") ||
    pathname.includes("/FairwayFox") ||
    pathname.includes("/PinSeeker") ||
    pathname.includes("/BunkerBandit") ||
    pathname.includes("/TheMulligan") ||
    pathname.includes("/KoalaFade") ||
    pathname.includes("/Sandgroper") ||
    pathname.includes("/BirdieBruce") ||
    pathname.includes("/WedgeWizard") ||
    pathname.includes("/ParTeeTime") ||
    pathname.includes("/GreenMachine");

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className={styles.shell}>
      <a href="#cgl-main" className={styles.skip}>
        Skip to content
      </a>

      <header className={styles.header} onKeyDown={(event) => {
        if (menuOpen && event.key === "Escape") {
          closeMenu();
          menuButton.current?.focus();
        }
      }}>
        <div className={styles.headerInner}>
          <Link
            href="/cgl"
            className={styles.brand}
            aria-label="CGL — Crossodog Golf League home"
            onClick={closeMenu}
          >
            <span className={styles.brandPlate}>
              <Image
                src="/cgl/cgl-logo-official.jpg"
                width={1914}
                height={816}
                alt="Crossodog Golf League"
                sizes="(max-width: 1060px) 109px, 126px"
              />
            </span>
          </Link>

        <div
          id="cgl-navigation"
          ref={navigation}
          className={`${styles.navWrap} ${menuOpen ? styles.navOpen : ""}`}
        >
          <div className={styles.navInner}>
            <nav aria-label="CGL navigation" className={styles.navigation}>
              {(featuredSummerSwing ? summerLinks : primaryLinks).map((link) => {
                const match = "match" in link && typeof link.match === "string" ? link.match : link.href;
                const active = isActive(pathname, match) || (featuredSummerSwing && link.href === "/cgl" && [CGL_SUMMER_SWING_PATH,"/cgl/competition"].includes(pathname));
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    onClick={closeMenu}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
            <div className={styles.mobileSupport}>
              <p>League support</p>
              {supportLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={closeMenu}>
                  {link.label}
                </Link>
              ))}
              <Link href="/cgs" onClick={closeMenu}>
                <House size={16} aria-hidden="true" /> CGS home
              </Link>
            </div>
          </div>
        </div>
          <div className={styles.headerActions}>
            <Link href={featuredSummerSwing ? CGL_SUMMER_SWING_STANDINGS : "/cgl/live"} aria-label="Live scores" className={`${styles.liveLink} ${featuredSummerSwing ? styles.mobileLive : ""}`} onClick={closeMenu}>
              <Radio size={16} aria-hidden="true" /> Live
            </Link>
            <Link href="/cgl/dashboard" className={styles.account} onClick={closeMenu}>
              <UserRound size={17} aria-hidden="true" />
              <span>My clubhouse</span>
            </Link>
            <button
              ref={menuButton}
              type="button"
              className={styles.menuButton}
              aria-expanded={menuOpen}
              aria-controls="cgl-navigation"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              onClick={() => {
                setMenuOpen(!menuOpen);
                if (!menuOpen) requestAnimationFrame(() => navigation.current?.querySelector("a")?.focus());
              }}
            >
              {menuOpen ? <X size={23} aria-hidden="true" /> : <Menu size={23} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {legacyPreview ? (
        <div className={styles.preview}>
          <div>
            <FlaskConical size={17} aria-hidden="true" />
            <strong>Design preview</strong>
            <span>
              {seasonOnePreview
                ? "Season 1 presentation and draft schedule. No live records or payments are changed."
                : "Sample scores. Real players and SGT results are in the Trial hub."}
            </span>
          </div>
        </div>
      ) : showMembershipNotice ? (
        <div className={styles.launch}>
          <span className={styles.launchStatus} aria-hidden="true" />
          <strong>
            {oneOffSalesOpen
              ? "CGL memberships and Casual Registration are open"
              : "Explore CGL membership options"}
          </strong>
          <span>Play without creating an account.</span>
          <Link href="/cgl/memberships">View membership options</Link>
        </div>
      ) : null}

      <main id="cgl-main" className={styles.main} tabIndex={-1}>
        {children}
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <Link href="/cgl" className={styles.footerLogo} aria-label="CGL home">
            <Image
              src="/cgl/cgl-logo-official.jpg"
              width={1914}
              height={816}
              alt="Crossodog Golf League"
            />
          </Link>
          <p>Two courses. Eighteen holes. One national simulator league.</p>
        </div>

        <div className={styles.footerNav}>
          <div>
            <strong>Compete</strong>
            <Link href="/cgl/competition">Current competition</Link>
            <Link href={featuredSummerSwing ? CGL_SUMMER_SWING_STANDINGS : "/cgl/leaderboard"}>Leaderboards</Link>
            <Link href="/cgl/calendar">Season calendar</Link>
            <Link href="/cgl/players">Players</Link>
          </div>
          <div>
            <strong>Join</strong>
            <Link href="/cgl/memberships">Memberships</Link>
            <Link href="/cgl/how-it-works">How it works</Link>
            <Link href="/cgl/rules">Rules & handicaps</Link>
            <Link href="/cgl/faq">FAQs</Link>
          </div>
          <div>
            <strong>Account</strong>
            <Link href="/cgl/dashboard">My clubhouse</Link>
            <Link href="/cgl/live">Live tournament</Link>
            <Link href="/cgl/trial">SGT trial</Link>
            <Link href="/cgl/terms">Membership policies</Link>
          </div>
        </div>

        <div className={styles.presenter}>
          <span>Presented by</span>
          <Image
            src="/cgl/cgs-logo-official.png"
            width={640}
            height={640}
            alt="Crossodog Golf Society"
          />
        </div>

        <div className={styles.footerBase}>
          <p>
            Official CGSBunker SGT results update throughout live play. Trial
            results remain separate.
          </p>
          <div>
            <Link href="/privacy">Privacy</Link>
            <Link href="/cgl/archive">Archive</Link>
            <Link href="/cgs">CGS home</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
