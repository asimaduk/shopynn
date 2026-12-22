import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Building2, Check, Headphones, LifeBuoy, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./section-heading";
import { cn } from "@/lib/utils";
import { fetchPublicBillingCatalog, pilotNoteFromCatalog, planPriceFromCatalog, type BillingCatalogGrouped } from "@/lib/ims-api";

const STATIC_PLANS = [
  {
    name: "Solo",
    price: "GHS 99",
    desc: "One branch for an owner and one cashier. The same till as Starter.",
    plan: "solo",
    features: [
      "1 branch · 2 users",
      "Inventory, products, sales & purchases",
      "Correct stock for one product",
      "Cash, MoMo, and credit",
      "Customers & suppliers",
      "Share or print receipts · reports",
    ],
    cta: "Get Started",
  },
  {
    name: "Starter",
    price: "GHS 149",
    desc: "Two branches and a small team, with stock transfers between them.",
    plan: "basic",
    features: [
      "Up to 2 branches · up to 5 users",
      "Stock transfers between those branches",
      "Correct stock for one product",
      "Inventory, products, sales & purchases",
      "Customers & suppliers (create & edit)",
      "Share or print receipts · reports & export",
      "Payments & WhatsApp support",
    ],
    cta: "Get Started",
  },
  {
    name: "Business",
    price: "GHS 349",
    desc: "Multi-branch ops with stock controls and reporting.",
    popular: true,
    plan: "standard",
    features: [
      "Up to 5 branches · up to 15 users",
      "Everything in Starter",
      "Stock adjustments & stock counts",
      "Supplier purchases · roles & permissions",
      "Reorder & expiry lists · notifications",
    ],
    cta: "Start now",
  },
  {
    name: "Scale",
    price: "GHS 649",
    desc: "Full platform plus customer online ordering.",
    plan: "premium",
    features: [
      "Up to 10 branches · up to 30 users",
      "Everything in Business",
      "Customer online orders & fulfilment",
      "Product catalog CSV export",
      "Audit logs · priority WhatsApp support",
    ],
    cta: "Start now",
  },
];

const ENTERPRISE_BENEFITS = [
  {
    icon: Building2,
    title: "Limits sized to the chain",
    body: "More branches and staff than Scale. The numbers follow the business, not a fixed cap.",
  },
  {
    icon: Upload,
    title: "Data migration",
    body: "Move products, stock, and customers off notebooks, spreadsheets, or the system you are leaving.",
  },
  {
    icon: LifeBuoy,
    title: "Assisted go-live",
    body: "We help load the catalog and train the people who will sell, so the first week is not a scramble.",
  },
  {
    icon: Headphones,
    title: "Priority onboarding",
    body: "A direct line while you roll out, instead of waiting with everyone else.",
  },
];

export function Pricing() {
  const [catalog, setCatalog] = useState<BillingCatalogGrouped | null>(null);

  useEffect(() => {
    fetchPublicBillingCatalog().then(setCatalog);
  }, []);

  const plans = STATIC_PLANS.map((p) => ({
    ...p,
    price: p.plan ? planPriceFromCatalog(catalog, p.plan) : p.price,
    pilotNote: p.plan ? pilotNoteFromCatalog(catalog, p.plan) : null,
  }));

  return (
    <section id="pricing" className="py-24 bg-muted/40">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading
          eyebrow="Pricing"
          title={<>Simple plans that <span className="text-gradient">grow with you.</span></>}
          subtitle="14-day free trial on every plan. No credit card required."
        />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p, i) => (
            <motion.div
              key={p.name}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className={cn(
                "relative rounded-xl p-8 flex flex-col border shadow-card",
                p.popular
                  ? "border-primary/40 bg-card ring-1 ring-primary/20"
                  : "border-border bg-card",
              )}
            >
              {p.popular && (
                <div className="absolute -top-3 right-6 text-[10px] uppercase tracking-widest bg-primary text-primary-foreground rounded-full px-3 py-1">
                  Most popular
                </div>
              )}
              <h3 className="font-display text-xl font-semibold">{p.name}</h3>
              <p className="text-sm mt-1 text-muted-foreground">{p.desc}</p>
              <div className="mt-6 flex items-end gap-1">
                <span className="font-display text-4xl font-semibold">{p.price}</span>
                <span className="text-sm pb-1.5 text-muted-foreground">/month</span>
              </div>
              {p.pilotNote && <p className="mt-1 text-xs text-muted-foreground">{p.pilotNote}</p>}
              <ul className="mt-6 space-y-3 text-sm flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="mt-8 bg-primary text-primary-foreground hover:bg-primary/90"
                size="lg"
                asChild
              >
                <Link to="/start-trial" search={{ plan: p.plan }}>
                  {p.cta}
                </Link>
              </Button>
            </motion.div>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          User limits include the owner.
        </p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mt-8 overflow-hidden rounded-2xl bg-[#1c1917] text-[#faf9f7] shadow-card"
        >
          <div className="grid gap-10 p-8 md:p-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <p className="text-xs uppercase tracking-widest text-[#faf9f7]/60">For larger chains</p>
              <h3 className="font-display mt-3 text-3xl sm:text-4xl font-semibold tracking-tight">Enterprise</h3>
              <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#faf9f7]/75">
                Same till, stock, and staff controls as Scale, with limits and onboarding built around a chain that has outgrown a fixed plan.
              </p>
              <p className="font-display mt-6 text-3xl font-semibold">Custom</p>
              <p className="mt-1 text-sm text-[#faf9f7]/60">A quote for your branches, users, and rollout.</p>
              <Button
                size="lg"
                className="mt-8 bg-[#faf9f7] text-[#1c1917] hover:bg-white"
                asChild
              >
                <a href="#contact">
                  Contact sales <ArrowRight className="ml-1 h-4 w-4" />
                </a>
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {ENTERPRISE_BENEFITS.map((benefit) => (
                <div key={benefit.title} className="rounded-xl border border-white/10 bg-white/5 p-5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-[#faf9f7]">
                    <benefit.icon className="h-4 w-4" />
                  </div>
                  <h4 className="font-display mt-4 font-semibold">{benefit.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#faf9f7]/70">{benefit.body}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
