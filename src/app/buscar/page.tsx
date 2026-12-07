import { Suspense } from "react";
import { SearchView } from "./SearchView";

export const metadata = { title: "Resultados" };

export default function Page() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
