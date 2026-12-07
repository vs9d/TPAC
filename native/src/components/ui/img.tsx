import { Image, type ImageProps } from "expo-image";
import { imageUrl } from "@/lib/config";
import { useTheme } from "@/lib/theme";

/** Cached image with a soft fade, for site paths and full URLs alike. */
export function Img({ src, style, ...rest }: Omit<ImageProps, "source"> & { src: string | null | undefined }) {
  const { c } = useTheme();
  return <Image source={imageUrl(src)} transition={220} cachePolicy="memory-disk" contentFit="cover" {...rest} style={[{ backgroundColor: c.bone }, style]} />;
}
