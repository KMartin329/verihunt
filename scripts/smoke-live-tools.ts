import { verifyPhysicalAddressTool } from "../src/lib/tools/address-verify";
import { checkOfficialAtsBoardsTool } from "../src/lib/tools/ats-boards";
import { probeCompanyCareersTool } from "../src/lib/tools/careers-probe";
import { checkEmailAndDnsTool } from "../src/lib/tools/dns-email";
import { inspectDomainRdapTool } from "../src/lib/tools/rdap";
import { inspectSslCertificateTool } from "../src/lib/tools/ssl-cert";

async function main() {
  console.log("Running live zero-key forensic tool smoke tests...\n");

  const results = await Promise.all([
    inspectDomainRdapTool("stripe.com"),
    checkEmailAndDnsTool("marcus@stripe-talent-onboarding.com", "stripe.com"),
    inspectSslCertificateTool("stripe.com"),
    checkOfficialAtsBoardsTool(["stripe"], "Software Engineer"),
    probeCompanyCareersTool("stripe.com"),
    verifyPhysicalAddressTool(
      "354 Oyster Point Blvd, South San Francisco, CA",
      "office"
    ),
  ]);

  const names = [
    "inspect_domain_rdap(stripe.com)",
    "check_email_and_dns(spoofed vs stripe.com)",
    "inspect_ssl_certificate(stripe.com)",
    "check_official_ats_boards(stripe, Software Engineer)",
    "probe_company_careers(stripe.com)",
    "verify_physical_address(Stripe HQ)",
  ];

  let failures = 0;
  results.forEach((res, idx) => {
    console.log(`[${res.status.toUpperCase()}] ${names[idx]}`);
    console.log(`  -> ${res.summary}`);
    if (res.sourceUrl) console.log(`  -> Source: ${res.sourceUrl}`);
    if (!res.ok) failures += 1;
  });

  console.log(`\nCompleted 6 live tool checks (${failures} failed).`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
