import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { LegalPageShell } from "@/components/landing/legal-page-shell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/about")({
  component: AboutRoute,
  head: () => ({
    meta: [
      { title: "About — Shopynn" },
      {
        name: "description",
        content:
          "Shopynn is shop management software for retailers in Ghana. Sales, stock, MoMo, credit, branches, and staff in one place.",
      },
    ],
    links: [{ rel: "canonical", href: "/about" }],
  }),
});

const audiences = [
  "Provision shops, minimarts, and supermarkets",
  "Boutiques, cosmetics, phone, and electronics shops",
  "Hardware, building materials, and spare parts dealers",
  "Wholesalers, distributors, and shops with more than one branch",
];

const points = [
  {
    title: "The till is the phone",
    body: "Cash, MoMo, and credit at the counter. Receipts can go out on WhatsApp. Cash sales still record when the internet drops and sync when you are back online.",
  },
  {
    title: "Stock you can explain",
    body: "Every sale, purchase, return, transfer, and adjustment is recorded, so a number on the shelf has a reason behind it.",
  },
  {
    title: "The shop when you are not there",
    body: "Today’s sales, stock, and staff actions are on your phone. Each person has their own login, and only sees what their role allows.",
  },
];

function AboutRoute() {
  return (
    <LegalPageShell>
      <article className="mx-auto max-w-3xl px-4">
        <p className="text-sm text-muted-foreground">
          <Link to="/" className="text-primary hover:underline">
            Home
          </Link>
          <span className="mx-2">/</span>
          <span>About</span>
        </p>
        <h1 className="font-display mt-4 text-3xl sm:text-5xl font-semibold tracking-tight">
          Shop management for retailers in Ghana
        </h1>
        <p className="mt-6 text-base sm:text-lg text-muted-foreground leading-relaxed">
          Spirit Orbit Software builds Shopynn so a shop can run sales, stock, MoMo payments, customer credit,
          branches, staff, and online orders from one place — on an Android phone and in any browser.
        </p>
        <p className="mt-4 text-muted-foreground leading-relaxed">
          Notebooks, WhatsApp, and spreadsheets fall behind the day. Owners call the shop to find out how sales went.
          MoMo payments are hard to match to a sale, and who owes what lives in someone’s head. Shopynn is the record
          those shops can trust.
        </p>

        <h2 className="font-display mt-12 text-2xl font-semibold">Who it is for</h2>
        <ul className="mt-4 space-y-2 text-muted-foreground">
          {audiences.map((item) => (
            <li key={item} className="flex gap-3">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <h2 className="font-display mt-12 text-2xl font-semibold">What you get</h2>
        <div className="mt-4 grid gap-4">
          {points.map((point) => (
            <section key={point.title} className="rounded-xl border border-border bg-card p-5 shadow-card">
              <h3 className="font-display text-lg font-semibold">{point.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{point.body}</p>
            </section>
          ))}
        </div>

        <p className="mt-12 text-muted-foreground leading-relaxed">
          The aim is simple: a small shop should know what it sold, what it has, who owes it, and what the staff did —
          from a phone, at a price the shop can afford.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button className="bg-primary text-primary-foreground hover:bg-primary/90" asChild>
            <Link to="/start-trial">
              Get started <ArrowRight className="ml-1 h-4 w-4" />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <a href="mailto:hello@shopynn.app">hello@shopynn.app</a>
          </Button>
        </div>
      </article>
    </LegalPageShell>
  );
}
