"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyReminder({ text }: { text: string }) {
  const [message, setMessage] = useState("");
  return <div>
    <Button type="button" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text);
        setMessage("복사했습니다.");
      } catch {
        setMessage("아래 문구를 직접 복사해 주세요.");
      }
    }}>독촉 문구 복사</Button>
    <p role="status">{message}</p>
    <p>{text}</p>
  </div>;
}
