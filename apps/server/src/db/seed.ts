import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { chats, messages, type MessageRole } from "./schema";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

const seedChats: Array<{
  title: string;
  messages: Array<{ role: MessageRole; content: string }>;
}> = [
  {
    title: "Force majeure in supply contracts",
    messages: [
      { role: "user", content: "Our client's supplier is claiming force majeure due to port strikes and refusing to deliver. The contract has a fairly standard FM clause. What's our position?" },
      { role: "assistant", content: "Port strikes can qualify as force majeure, but the supplier must show the event was unforeseeable, beyond their control, and that they took reasonable steps to mitigate. Key questions: Does the FM clause explicitly list labor disputes or strikes? When did the supplier notify your client? Are alternative shipping routes available?" },
      { role: "user", content: "The clause lists 'labor disputes' but doesn't mention strikes specifically. Notification came 3 weeks after the strikes started." },
      { role: "assistant", content: "The late notification weakens their position significantly. Most FM clauses require prompt notice — 3 weeks is likely unreasonable. On the wording, 'labor disputes' is broad enough to encompass strikes in most jurisdictions. However, you can argue that the delay in notification constitutes a breach of the notice requirement, potentially forfeiting their right to rely on the clause entirely." },
      { role: "user", content: "What remedies should we pursue?" },
      { role: "assistant", content: "I'd recommend a two-track approach: First, send a formal notice disputing the FM claim on the grounds of late notification and failure to mitigate, reserving all rights to damages. Second, explore cover — your client should source from an alternative supplier and document the price differential. This positions you for a damages claim covering the cost difference plus any consequential losses, assuming the contract doesn't exclude them." },
    ],
  },
  {
    title: "GDPR compliance for new SaaS product",
    messages: [
      { role: "user", content: "We're advising a startup launching a SaaS tool that processes employee performance data for EU-based companies. What GDPR issues should we flag?" },
      { role: "assistant", content: "Several key issues here. First, the lawful basis for processing — employee performance data is sensitive in practice, even if not special category data. Legitimate interest or contractual necessity are likely bases, but you'll need a robust balancing test. Second, the startup will be a data processor, so you need a compliant Article 28 data processing agreement with each customer." },
      { role: "user", content: "They also want to use aggregated data to train ML models. Is that a problem?" },
      { role: "assistant", content: "Yes, this is a major issue. Even if data is aggregated, you need to verify true anonymization — if there's any risk of re-identification, it's still personal data. If the original processing was based on contractual necessity, using it for ML training is a new purpose and likely incompatible. You'd need separate consent or a compelling legitimate interest argument. I'd also flag Article 22 — if the ML models produce decisions with legal or significant effects on employees, there are automated decision-making restrictions." },
      { role: "user", content: "What about international transfers? The startup is US-based." },
      { role: "assistant", content: "Post-Schrems II, you'll need Standard Contractual Clauses (the new 2021 SCCs) plus a Transfer Impact Assessment. Given the nature of the data, you should also implement supplementary measures — encryption where the keys remain in the EU, pseudonymization before transfer, and contractual commitments to challenge any government access requests. Consider whether the startup can offer EU-based data residency as an option, which would simplify things considerably." },
      { role: "user", content: "Should we recommend a DPIA?" },
      { role: "assistant", content: "Absolutely, a Data Protection Impact Assessment is mandatory here. You're looking at systematic monitoring of employees, processing at scale, and potentially innovative use of technology (ML). That ticks at least two of the Article 35 criteria. The DPIA should cover the full data lifecycle, assess risks to data subjects, and document the mitigation measures. I'd also recommend consulting the relevant supervisory authority if the DPIA reveals high residual risks." },
    ],
  },
  {
    title: "Shareholder dispute — minority oppression",
    messages: [
      { role: "user", content: "Minority shareholder (20%) in a private company claims the majority is squeezing them out. They've been excluded from board meetings and dividends haven't been paid in 3 years despite healthy profits. What are our options?" },
      { role: "assistant", content: "This has the hallmarks of a classic unfair prejudice petition under Section 994 of the Companies Act 2006. Your client can argue that exclusion from management and the withholding of dividends are conduct unfairly prejudicial to their interests as a member. The fact that the company is profitable but not distributing dividends strengthens the case — it suggests the majority is benefiting through salary or other means while freezing out the minority." },
      { role: "user", content: "Is there a shareholders' agreement?" },
      { role: "assistant", content: "That's critical to check. If there's a shareholders' agreement with drag-along, tag-along, or deadlock provisions, those contractual remedies may need to be exhausted first. Also look for any pre-emption rights or valuation mechanisms — courts sometimes decline to intervene where there's a contractual exit route available. If there's no SHA, your client's position is actually stronger for a Section 994 petition because there's no agreed mechanism to resolve the dispute." },
      { role: "user", content: "No SHA. What remedy should we seek?" },
      { role: "assistant", content: "The most common remedy is a buy-out order — the court orders the majority to purchase the minority's shares at fair value. Push for a valuation on a non-discounted basis, meaning no minority discount. The leading case is Re Bird Precision Bellows — courts have consistently held that in quasi-partnership companies, shares should be valued pro rata without discount. You should also seek an order for disclosure of the company's financial records to establish the true value." },
      { role: "user", content: "They're also worried about the majority stripping assets before trial." },
      { role: "assistant", content: "Apply for interim relief immediately. A freezing injunction under CPR Part 25 can prevent asset dissipation. You'll need to show a good arguable case (straightforward here) and a real risk of dissipation — the pattern of exclusion and dividend withholding supports this. Also consider applying for an order requiring the company to maintain its assets in the ordinary course of business. File this urgently — if assets are being moved, you may need a without-notice application." },
    ],
  },
  {
    title: "Employment termination — constructive dismissal risk",
    messages: [
      { role: "user", content: "Client wants to restructure their sales team and effectively demote the VP of Sales to a regional role. The VP has been underperforming but there's no formal PIP on record. How do we handle this without triggering a constructive dismissal claim?" },
      { role: "assistant", content: "This is high risk. A significant unilateral change to role, title, or responsibilities can constitute a fundamental breach of the employment contract, giving the VP grounds for constructive dismissal. Without a documented PIP, you lack the paper trail showing the VP was given a fair opportunity to improve. Before making any changes, I'd recommend starting with a formal performance management process." },
      { role: "user", content: "The client doesn't want to wait 3 months for a PIP. Can we offer a settlement?" },
      { role: "assistant", content: "Yes, a settlement agreement is the cleanest route here. Initiate a protected conversation under Section 111A of the Employment Rights Act 1996. This allows you to have an off-the-record discussion about exit terms without it being used as evidence in an unfair dismissal claim. Offer a reasonable package — I'd suggest 3-6 months' salary plus notice pay, accelerated vesting of any equity, and an agreed reference. The cost is almost certainly less than litigation." },
      { role: "user", content: "What if the VP rejects the offer and we proceed with the restructure anyway?" },
      { role: "assistant", content: "Then you need to frame it as a genuine redundancy situation — the old role is eliminated and a new, different role is created. Crucially, the restructure must be real and not a pretext for removing one person. Follow a fair consultation process: explain the business rationale, consider alternatives, and offer the regional role as suitable alternative employment. If the VP rejects the alternative role, the dismissal may be fair by reason of redundancy, but only if the process is beyond reproach." },
      { role: "user", content: "Are there any additional risks we should flag to the client?" },
      { role: "assistant", content: "Three things. First, check if the VP has any protected characteristics — if they're over 40, pregnant, or recently raised a complaint, the restructure could be reframed as discrimination or whistleblower retaliation. Second, review the employment contract for any role-specific guarantees or change-of-control provisions. Third, consider the team optics — other employees will be watching how this is handled, and a botched process can trigger wider retention issues. Document the legitimate business rationale for the restructure thoroughly." },
    ],
  },
];

async function seed() {
  for (const chat of seedChats) {
    const [inserted] = await db
      .insert(chats)
      .values({ title: chat.title })
      .returning({ id: chats.id });

    await db.insert(messages).values(
      chat.messages.map((m) => ({
        chatId: inserted.id,
        content: m.content,
        role: m.role,
      })),
    );

    console.log(`Seeded chat "${chat.title}" with ${chat.messages.length} messages`);
  }

  console.log("Done!");
  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
