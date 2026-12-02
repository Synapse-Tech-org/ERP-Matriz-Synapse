import { Suspense } from "react";

import { ExigeTelefonia } from "@/components/telefonia/exige-telefonia";
import { PaginaTelefonia } from "@/components/telefonia/pagina-telefonia";

export default function Telefonia() {
  return (
    <ExigeTelefonia>
      <Suspense>
        <PaginaTelefonia />
      </Suspense>
    </ExigeTelefonia>
  );
}
