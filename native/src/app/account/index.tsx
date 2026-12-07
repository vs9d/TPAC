import { Redirect } from "expo-router";
/** thetpac.com/account links open the app's account tab. */
export default function AccountIndex() {
  return <Redirect href="/profile" />;
}
