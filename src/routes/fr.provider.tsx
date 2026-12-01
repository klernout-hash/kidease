import { createFileRoute } from "@tanstack/react-router";
import {
  ProviderPage,
  providerBeforeLoad,
  providerLoader,
  providerHead,
  providerValidateSearch,
} from "@/routes/provider";

export const Route = createFileRoute("/fr/provider")({
  beforeLoad: providerBeforeLoad,
  loader: providerLoader,
  head: providerHead,
  validateSearch: providerValidateSearch,
  component: ProviderPage,
});
