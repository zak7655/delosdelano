import { createFileRoute } from "@tanstack/react-router";
import { QuizResultScreen } from "@/components/QuizResultScreen";

export const Route = createFileRoute("/result")({
  head: () => ({
    meta: [
      { title: "Результат — DeloSdelano" },
      { name: "description", content: "Ваш тип прокрастинации, триггер и оценка влияния." },
    ],
  }),
  component: QuizResultScreen,
});
