// Push-to-talk shared by the phone's mic button and the Soundbox top key.
import { useRef, useState } from "react";
import { recorder, sendText } from "../store/controller";
import { useStore } from "../store/useStore";
import { stopReply, unlockAudio } from "./audio";
import { useT } from "./i18n";
import { wf } from "../store/workflow";

export function useTalk() {
  const wsStatus = useStore((s) => s.wsStatus);
  const toast = useStore((s) => s.toast);
  const { t } = useT();
  const [listening, setListening] = useState(false);
  const holding = useRef(false);
  const online = wsStatus === "open";

  const start = async () => {
    if (holding.current || !online) return;
    holding.current = true;
    unlockAudio();
    stopReply();
    setListening(true);
    wf.micStart();
    try {
      await recorder.start();
    } catch (e) {
      holding.current = false;
      setListening(false);
      toast("error", t("sb.micErr", { msg: (e as Error).message }));
      wf.error("MIC", (e as Error).message);
    }
  };
  const end = () => {
    if (!holding.current) return;
    holding.current = false;
    setListening(false);
    recorder.stop();
    wf.micStop();
  };
  const say = (text: string) => {
    unlockAudio();
    stopReply();
    sendText(text);
  };
  return { listening, online, start, end, say };
}
