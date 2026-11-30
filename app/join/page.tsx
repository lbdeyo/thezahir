"use client";

import Navigation from "../components/Navigation";
import { Suspense, useEffect, useState } from "react";
import {
  CustomDonation,
  DonationStatusAlert,
  MonthlyMemberships,
  OneTimeDonations,
  YearlyMemberships,
} from "../components/DonationOptions";

const JOIN_LINKS = [
  { id: "monthly", label: "monthly" },
  { id: "yearly", label: "yearly" },
  { id: "give-once", label: "give once" },
  { id: "other-ways-to-give", label: "other ways to give" },
];

function JoinSubnav() {
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    const marker = 96;

    const updateActive = () => {
      let current = "";
      for (const link of JOIN_LINKS) {
        const section = document.getElementById(link.id);
        if (!section) continue;
        if (section.getBoundingClientRect().top <= marker) current = link.id;
      }
      setActiveId(current);
    };

    updateActive();
    window.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive);
    return () => {
      window.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, []);

  return (
    <nav
      aria-label="Ways to give"
      className="sticky top-0 z-20 -mx-4 mb-14 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-sm sm:-mx-8"
    >
      <ul className="flex gap-x-6 overflow-x-auto px-4 py-3 text-[15px] [scrollbar-width:none] sm:px-8 [&::-webkit-scrollbar]:hidden">
        {JOIN_LINKS.map((link) => {
          const isActive = activeId === link.id;
          return (
            <li key={link.id} className="shrink-0">
              <a
                href={`#${link.id}`}
                aria-current={isActive ? "true" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  setActiveId(link.id);
                  document.getElementById(link.id)?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                  history.replaceState(null, "", `#${link.id}`);
                }}
                className={`whitespace-nowrap transition-colors hover:text-[#e6ad06] ${
                  isActive ? "text-[#e6ad06]" : "text-white/90"
                }`}
              >
                {link.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const FOUNDING_DONORS = [
  "Aneesa Sheikh",
  "Leonard Hough and Jeanie Ockenden",
  "Christina Howe",
  "Noah and Jen Masterson",
  "Joe and Bev Hanlon",
  "Anonymous",
  "Eric Graham",
  "William Deyo",
  "Debbie Deyo-Howe",
  "Stephanie and Russ Deyo",
  "John and Nancy Masterson",
  "Jason Neulander",
  "Elizabeth and Rick Bowerman",
];

function JoinContent() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] font-sans text-white">
      <Navigation />
      <DonationStatusAlert />

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-8 pt-8 sm:pt-10 pb-20">
        <section className="mb-8">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-8">
            Join The Zahir
          </h1>
          <div className="max-w-3xl space-y-5 text-lg text-neutral-300">
            <p>Help us create meaningful theater and storytelling</p>
            <p>
              The Zahir Productions is a 501(c)(3) tax-exempt organization. All
              donations are tax-deductible to the full extent permitted by law.
            </p>
          </div>
        </section>

        <JoinSubnav />

        <MonthlyMemberships id="monthly" />
        <YearlyMemberships id="yearly" />
        <OneTimeDonations id="give-once" />
        <CustomDonation />

        <section id="other-ways-to-give" className="mb-16 scroll-mt-20">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mb-6">
            Other Ways to Give
          </h2>
          <p className="max-w-3xl text-lg text-neutral-300">
            We also accept stocks, donor advised funds (DAF), and other forms
            of giving.{" "}
            <a
              href="https://www.every.org/the-zahir-productions?code=ffd2e9ec#/donate"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#e6ad06] hover:underline"
            >
              Learn more.
            </a>
          </p>
        </section>

        <section id="founding-donors-circle">
          <div className="rounded-lg border border-white/10 bg-black p-6 sm:p-8">
            <h3 className="text-2xl font-bold text-white mb-4">
              The Zahir&apos;s Founding Donors Circle
            </h3>
            <p className="text-lg text-neutral-300 mb-8">
              We offer our eternal thanks to the following supporters who have
              helped launch The Zahir.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {FOUNDING_DONORS.map((name) => (
                <div
                  key={name}
                  className="flex items-center text-lg text-neutral-300"
                >
                  <svg
                    className="w-5 h-5 mr-3 shrink-0"
                    fill="#e6ad06"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function LoadingFallback() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] font-sans text-white">
      <Navigation />
      <main className="max-w-5xl mx-auto px-4 sm:px-8 pt-8 sm:pt-10 pb-20">
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-8">
          Join The Zahir
        </h1>
      </main>
    </div>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <JoinContent />
    </Suspense>
  );
}
