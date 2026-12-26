export interface DemoPreset {
  id: string;
  label: string;
  badge: string;
  badgeTone: "danger" | "safe" | "warn";
  description: string;
  mode: "url" | "text";
  contextHint: "job" | "recruiter" | "rental";
  content: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "fake-stripe-recruiter",
    label: "Fake Stripe Recruiter",
    badge: "Impersonation Scam",
    badgeTone: "danger",
    description:
      "Recruiter outreach using a spoofed hiring domain, equipment-check hook, and role missing from Stripe's real ATS.",
    mode: "text",
    contextHint: "recruiter",
    content: `From: Marcus Vance <marcus.vance@stripe-talent-onboarding.com>
Subject: Immediate Remote Offer — Staff AI Systems Engineer ($245,000 + Sign-On)

Hi there,

Our executive hiring committee at Stripe reviewed your GitHub profile and fast-tracked you for our Remote Staff AI Systems Engineer role (Req #STR-99421).

Because this seat closes within 24 hours, we are skipping the standard portal application. Reply to confirm interest and add our hiring director on Telegram (@stripe_exec_hr) for a 15-minute text-based screening.

Once approved, we will email you a digital check to purchase your MacBook Pro and work desk from our authorized vendor before Day 1.

Best,
Marcus Vance
Senior Technical Recruiter, Stripe Inc.
Office: 354 Oyster Point Blvd, South San Francisco, CA
Website: https://stripe-talent-onboarding.com/careers`,
  },
  {
    id: "verified-stripe-ats",
    label: "Verified Real Job (Stripe)",
    badge: "Legitimate Check",
    badgeTone: "safe",
    description:
      "Cross-verifies a real engineering opening directly against stripe.com RDAP, SSL, DNS, Greenhouse ATS, and HQ address.",
    mode: "text",
    contextHint: "job",
    content: `Company: Stripe
Official Website: https://stripe.com
Careers Page: https://stripe.com/jobs
Role Title: Software Engineer
Application Portal: https://boards.greenhouse.io/stripe
Contact Domain: @stripe.com
Headquarters Address: 354 Oyster Point Blvd, South San Francisco, CA 94080

Description:
Stripe is hiring Software Engineers across Backend, Infrastructure, and Payments teams. Standard multi-stage technical interview process via official Greenhouse application portal. No upfront fees or third-party messaging apps required.`,
  },
  {
    id: "rental-sublet-scam",
    label: "Suspicious Rental Sublet",
    badge: "Rental Fraud",
    badgeTone: "warn",
    description:
      "Below-market Manhattan sublet with an overseas landlord story, free webmail, wire deposit request, and address check.",
    mode: "text",
    contextHint: "rental",
    content: `LUXURY 2BR APARTMENT — MIDTOWN MANHATTAN — $1,350/MONTH (ALL UTILITIES INCLUDED!)

Available immediately! Fully furnished 2-bedroom apartment at 350 Fifth Avenue, Apt 44B, New York, NY 10118.

I am a doctor currently relocated to London on a 2-year medical mission so I am looking for a trustworthy tenant rather than high profit. Unfortunately I have the keys with me in the UK so an inside tour is not possible before payment, though you are welcome to drive past the outside of the building.

To lock in the apartment and have the keys FedExed overnight, email me directly at dr.robert.harrison.rentals99@gmail.com with your full name, copy of your passport/driver's license, and readiness to send the $1,350 security deposit via Zelle or wire transfer today. First come, first served!`,
  },
];
