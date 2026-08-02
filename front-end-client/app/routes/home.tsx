import type { Route } from "./+types/home";
import { ExplorationCanvas } from "~/components/exploration/exploration-canvas";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Harness" },
    { name: "description", content: "Collaborate with your agent through daily-log explorations." },
  ];
}

export default function Home() {
  return <ExplorationCanvas />;
}
