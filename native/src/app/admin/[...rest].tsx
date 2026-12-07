import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ExternalLink } from "lucide-react-native";
import { openSiteAdmin } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { AdminPage } from "@/components/admin/kit";

/** Admin pages that only exist on the website (desktop tools such as the print-area editor or CSV import): open them there. */
export default function AdminOnWebsite() {
  const { rest } = useLocalSearchParams<{ rest: string[] | string }>();
  const { isAr, locale } = useI18n();
  const path = (Array.isArray(rest) ? rest : [rest]).filter(Boolean).join("/");
  useEffect(() => { openSiteAdmin(path, locale); }, [path, locale]);
  return (
    <AdminPage title={isAr ? "لوحة الموقع" : "Website dashboard"} site={path}>
      <Empty icon={ExternalLink} title={isAr ? "هذي الصفحة بلوحة الموقع" : "This page is on the website dashboard"} body={isAr ? "انفتحت بالمتصفح. ترجع هنا بعد ما تخلص." : "It opened in the browser. Come back here when you're done."} />
      <Button kind="outline" title={isAr ? "ارجع للإدارة" : "Back to admin"} onPress={() => (router.canGoBack() ? router.back() : router.replace("/admin"))} />
    </AdminPage>
  );
}
