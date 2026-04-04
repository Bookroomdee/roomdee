import { useTranslations } from "next-intl";

type Props = {
  email: string;
};

export default function RegisterConfirmation({ email }: Props) {
  const t = useTranslations("auth");

  return (
    <div>
      <h2>{t("confirmation.title")}</h2>
      <p>{t("confirmation.message", { email })}</p>
      <p>{t("confirmation.spam")}</p>
    </div>
  );
}
