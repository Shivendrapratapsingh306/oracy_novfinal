import type { Metadata } from "next";
import { QuestionnairePage } from "@/features/questionnaire/QuestionnairePage";

export const metadata: Metadata = { title: "Questionnaire" };

export default function Page() {
  return <QuestionnairePage />;
}
