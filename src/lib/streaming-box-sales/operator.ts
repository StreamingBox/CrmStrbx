export const STREAMING_BOX_SALES_OPERATOR_EMAIL = "cuentastrbx@gmail.com";

export function isAuthorizedSalesOperator(user: {
  email: string;
  role: string;
}): boolean {
  return (
    user.role.trim().toLowerCase() === "admin" &&
    user.email.trim().toLowerCase() === STREAMING_BOX_SALES_OPERATOR_EMAIL
  );
}
