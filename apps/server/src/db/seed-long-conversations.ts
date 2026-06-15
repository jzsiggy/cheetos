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

const legalTopics = [
  {
    user: "What are the key considerations for cross-border M&A transactions involving regulated entities?",
    assistant:
      "Cross-border M&A involving regulated entities requires careful attention to multiple jurisdictional requirements. Key considerations include: regulatory approvals from each relevant authority (banking regulators, competition authorities, foreign investment review boards), change-of-control provisions in licenses and permits, employment law implications across jurisdictions, tax structuring to avoid double taxation, and cultural due diligence. The timeline is typically 6-18 months depending on the number of regulators involved.",
  },
  {
    user: "How should we structure the indemnification provisions in this acquisition agreement?",
    assistant:
      "Indemnification provisions should address several layers. First, establish a materiality qualifier — decide whether the threshold applies to both breach determination and loss calculation, or just one (the 'double materiality' issue). Second, set a basket (deductible vs. tipping basket) at 0.5-1% of enterprise value. Third, cap total indemnification at 10-20% of purchase price for general reps, with carve-outs for fundamental reps at 100%. Fourth, define the survival period — 12-18 months for general reps, statute of limitations for fundamental and tax reps.",
  },
  {
    user: "Our client received a data subject access request. What's the deadline and scope?",
    assistant:
      "Under GDPR Article 15, you must respond within one calendar month from receipt. This can be extended by two further months for complex or numerous requests, but you must inform the data subject of the extension within the first month. The scope covers all personal data you process about them: source of the data, purposes, recipients (including third countries), retention periods, and their rights. Provide the data in a commonly used electronic format if requested electronically. Don't forget to verify the requester's identity before disclosure.",
  },
  {
    user: "Can you explain the implications of the new EU AI Act for our client's legal tech product?",
    assistant:
      "The EU AI Act categorizes AI systems by risk level. Legal tech tools that assist in legal research or drafting are likely 'limited risk' — requiring transparency obligations (users must know they're interacting with AI). However, if the tool influences judicial decisions or access to justice, it could be classified as 'high risk,' triggering extensive requirements: conformity assessments, quality management systems, human oversight mechanisms, data governance, logging, and registration in the EU database. The penalties for non-compliance are severe — up to €35 million or 7% of global turnover.",
  },
  {
    user: "What's the best approach for resolving a multi-party international arbitration?",
    assistant:
      "Multi-party international arbitration requires careful procedural planning. First, ensure the arbitration agreement covers all parties — privity issues are the most common challenge. Consider joinder and consolidation provisions under your chosen rules (ICC, LCIA, SIAC). For tribunal constitution, multi-party scenarios complicate the typical party-appointed arbitrator model — the Dutco principle requires equal treatment. Choose a seat with arbitration-friendly courts and consider the availability of interim measures. Discovery scope varies dramatically between common law and civil law arbitrators.",
  },
  {
    user: "How do we handle potential antitrust issues in this joint venture?",
    assistant:
      "Joint ventures create unique antitrust risks. First, assess whether the JV constitutes a concentration requiring merger control filings — in the EU, a 'full function' JV triggers the Merger Regulation. Second, address information exchange protocols — competitively sensitive information must be ring-fenced between parents and the JV. Third, define the JV's scope narrowly to avoid spill-over effects into markets where parents compete. Fourth, include antitrust compliance provisions in the JV agreement covering pricing, market allocation, and customer/supplier interactions.",
  },
  {
    user: "What are the whistleblower protection requirements under the EU Whistleblower Directive?",
    assistant:
      "The EU Whistleblower Directive (2019/1937) requires companies with 50+ employees to establish internal reporting channels. Key requirements: reports must be acknowledged within 7 days, feedback provided within 3 months, confidentiality of the whistleblower's identity must be guaranteed, and retaliation is prohibited (including dismissal, demotion, intimidation, and blacklisting). The directive covers breaches of EU law across many areas including public procurement, financial services, product safety, data protection, and environmental protection. National implementations vary — check local transposition laws.",
  },
  {
    user: "Our client wants to implement a stock option plan for employees across 5 EU countries. What should we consider?",
    assistant:
      "Multi-jurisdictional equity plans are complex. Tax treatment varies dramatically: in some countries, options are taxed at exercise (as employment income), in others at grant or sale. Social security contributions may apply in addition to income tax. Securities law compliance is needed in each jurisdiction — most EU countries have prospectus exemptions for employee share schemes, but the thresholds and conditions differ. Employment law considerations include whether options form part of acquired rights on business transfer, and termination provisions (good/bad leaver). Consider a global umbrella plan with country-specific sub-plans.",
  },
  {
    user: "How should we approach intellectual property due diligence for this tech acquisition?",
    assistant:
      "IP due diligence for tech acquisitions should cover: (1) Ownership — verify all IP is properly assigned from founders, employees, and contractors; check for open-source license contamination in the codebase. (2) Protection — review patent portfolio strength, trademark registrations, trade secret measures. (3) Freedom to operate — identify potential infringement risks from third-party patents. (4) Encumbrances — check for licenses, pledges, or restrictions on IP transfer. (5) Litigation — review pending or threatened IP disputes. (6) Key dependencies — identify critical third-party licenses that need consent for change of control.",
  },
  {
    user: "What are the legal requirements for implementing AI-powered contract review?",
    assistant:
      "Implementing AI contract review involves several legal considerations. Professional responsibility rules may require lawyer supervision of AI-generated analysis — the ABA has issued guidance that lawyers must understand AI limitations and verify outputs. Data protection is critical — client documents may contain personal data and privileged information, so processing must comply with GDPR and legal professional privilege rules. Liability allocation between the AI vendor and the law firm needs contractual clarity. Consider also regulatory requirements for legal tech in specific jurisdictions, insurance coverage for AI-assisted work, and transparent disclosure to clients about AI usage.",
  },
];

function generateMessages(count: number) {
  const msgs: Array<{ role: MessageRole; content: string }> = [];
  for (let i = 0; i < count; i++) {
    const topic = legalTopics[i % legalTopics.length];
    const variation = Math.floor(i / legalTopics.length) + 1;
    const suffix =
      variation > 1
        ? ` (Follow-up #${variation}: please elaborate on the practical implications and provide specific examples or case references.)`
        : "";
    msgs.push({ role: "user", content: topic.user + suffix });
    msgs.push({
      role: "assistant",
      content:
        topic.assistant +
        (variation > 1
          ? ` To elaborate further on iteration ${variation}: the practical implications extend to compliance timelines, resource allocation, and stakeholder communication. Each jurisdiction may impose different procedural requirements that must be carefully mapped and tracked throughout the process.`
          : ""),
    });
  }
  return msgs;
}

const longChats = [
  {
    title: "Comprehensive M&A due diligence review (long)",
    messageCount: 2000,
  },
  {
    title: "Ongoing regulatory compliance analysis (long)",
    messageCount: 2000,
  },
  {
    title: "Multi-year litigation strategy and case history (very long)",
    messageCount: 5000,
  },
];

async function seed() {
  for (const chat of longChats) {
    const [inserted] = await db
      .insert(chats)
      .values({ title: chat.title })
      .returning({ id: chats.id });

    const msgs = generateMessages(chat.messageCount);
    const baseTime = Date.now();

    const batchSize = 50;
    for (let i = 0; i < msgs.length; i += batchSize) {
      const batch = msgs.slice(i, i + batchSize);
      await db.insert(messages).values(
        batch.map((m, j) => ({
          chatId: inserted.id,
          content: m.content,
          role: m.role,
          createdAt: new Date(baseTime + (i + j) * 1000),
        })),
      );
    }

    console.log(
      `Seeded chat "${chat.title}" with ${msgs.length} messages`,
    );
  }

  console.log("Done! Long conversation seed complete.");
  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
