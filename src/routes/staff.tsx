import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * /staff is the staff desk's short address. Staff work on the daycare desk's
 * Today tab, so this hands over to it (sign-in is handled there).
 */
export const Route = createFileRoute("/staff")({
  beforeLoad: () => {
    throw redirect({ to: "/provider", search: { desk: "today" }, statusCode: 302 });
  },
});
