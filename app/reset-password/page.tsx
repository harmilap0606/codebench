import PasswordRecovery from "@/components/auth/password-recovery";

export const metadata = { title: "Reset password | CodeBench" };

export default function ResetPasswordPage() {
  return <PasswordRecovery mode="reset" />;
}
