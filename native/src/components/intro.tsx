import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { useVideoPlayer, VideoView } from "expo-video";

const CLIP = require("../../assets/intro.mp4");
/** longest the intro may hold the app, even if the video stalls */
const MAX_MS = 5500;

/**
 * The launch screen: the TPAC logo reveal on black, once per app start, then a fade into the app.
 * The native splash is plain black, so it hands over to the video without a seam. A tap skips it.
 * Muted and mixed with other audio, so music already playing on the phone keeps going.
 */
export function Intro() {
  const [done, setDone] = useState(false);
  const { width, height } = useWindowDimensions();
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
  }, []);
  const player = useVideoPlayer(CLIP, (p) => {
    p.muted = true;
    p.loop = false;
    p.audioMixingMode = "mixWithOthers";
    p.play();
  });

  useEffect(() => {
    const end = player.addListener("playToEnd", finish);
    const status = player.addListener("statusChange", ({ status }) => { if (status === "error") finish(); });
    const timer = setTimeout(finish, MAX_MS);
    player.play(); // again once the view is on screen (the web player only starts from here)
    return () => { end.remove(); status.remove(); clearTimeout(timer); };
  }, [player, finish]);

  if (done) return null;
  const size = Math.min(width, height, 560);
  return (
    <Animated.View exiting={FadeOut.duration(420)} style={[StyleSheet.absoluteFill, s.wrap]} testID="intro">
      <StatusBar style="light" />
      <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="TPAC" style={[StyleSheet.absoluteFill, s.wrap]}>
        <VideoView
          player={player}
          style={{ width: size, height: size, backgroundColor: "#000" }}
          contentFit="contain"
          nativeControls={false}
          allowsPictureInPicture={false}
          fullscreenOptions={{ enable: false }}
          pointerEvents="none"
        />
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: "#000", alignItems: "center", justifyContent: "center", zIndex: 1000 },
});
