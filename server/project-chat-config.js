export const defaultProjectChatConversationId = "6ab1f284-555c-83ec-9195-f119b7a17209";

export function projectChatConversationId() {
  const value = String(process.env.ASK_CHATGPT_CONVERSATION_ID || "").trim();
  return value || defaultProjectChatConversationId;
}
