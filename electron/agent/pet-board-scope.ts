import {
  ASSISTANT_THREAD_ID,
  type AgentConfig,
  type ScheduledTask,
  type WeChatChat,
} from "../../shared/types.js";

export interface PetBoardTaskScope {
  visible: boolean;
  yxyThreadId: string | null;
}

function isDirectOwnerThread(config: AgentConfig, chats: WeChatChat[], threadId: string): boolean {
  if (!threadId || threadId === "filehelper" || threadId.endsWith("@chatroom")) return false;
  if (config.threadRoles?.[threadId] !== "owner") return false;
  const chat = chats.find((item) => item.id === threadId);
  if (chat) return chat.kind === "direct";
  return threadId.startsWith("wxid_");
}

export function resolveYxyThreadId(
  config: AgentConfig,
  chats: WeChatChat[],
  task?: Pick<ScheduledTask, "targetThreadId" | "targetLabel">,
  previousId?: string | null,
): string | null {
  const ownerIds = Object.keys(config.threadRoles || {}).filter((threadId) =>
    isDirectOwnerThread(config, chats, threadId),
  );
  if (previousId && ownerIds.includes(previousId)) return previousId;

  const aliasMatch = ownerIds.find(
    (threadId) => config.threadAliases?.[threadId]?.trim().toLowerCase() === "yxy",
  );
  if (aliasMatch) return aliasMatch;

  const chatMatch = ownerIds.find((threadId) => {
    const chat = chats.find((item) => item.id === threadId);
    return chat?.displayName?.trim().toLowerCase() === "yxy";
  });
  if (chatMatch) return chatMatch;

  if (task && ownerIds.includes(task.targetThreadId) && task.targetLabel?.trim().toLowerCase() === "yxy") {
    return task.targetThreadId;
  }

  return null;
}

export function resolvePetBoardTaskScope(
  config: AgentConfig,
  chats: WeChatChat[],
  task: Pick<ScheduledTask, "targetThreadId" | "targetLabel">,
  previousYxyThreadId?: string | null,
): PetBoardTaskScope {
  const yxyThreadId = resolveYxyThreadId(config, chats, task, previousYxyThreadId);
  return {
    yxyThreadId,
    visible: task.targetThreadId === ASSISTANT_THREAD_ID || task.targetThreadId === yxyThreadId,
  };
}
