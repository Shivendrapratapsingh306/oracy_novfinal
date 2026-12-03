import type { Metadata } from "next";
import { GroupQuiz } from "@/features/questionnaire/GroupQuiz";

export const metadata: Metadata = { title: "Group quiz" };

export default function Page({ params }: { params: { code: string } }) {
  return <GroupQuiz code={params.code.toUpperCase()} />;
}
