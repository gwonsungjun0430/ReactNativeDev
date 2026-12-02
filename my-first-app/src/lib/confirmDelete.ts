import { Alert, Platform } from "react-native";

// 삭제 전 확인 창 (웹과 폰 모두 동작)
export function confirmDelete(title: string, onConfirm: () => void) {
  const message = `정말 삭제하겠습니까?\n\n"${title}"`;

  if (Platform.OS === "web") {
    if ((globalThis as any).confirm(message)) onConfirm();
    return;
  }

  Alert.alert("삭제", message, [
    { text: "취소", style: "cancel" },
    { text: "삭제", style: "destructive", onPress: onConfirm },
  ]);
}