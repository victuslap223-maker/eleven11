import { useEffect, useRef, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { FriendsHub } from './components/FriendsHub';
import { LandingPage } from './components/LandingPage';
import type { AppSection } from './components/Navbar';
import { useSocketChat } from './hooks/useSocketChat';
import { useTheme } from './hooks/useTheme';
import { generateRandomAlias, validateProfileInput } from './shared/chatLogic';
import type { UserSessionProfile } from './types/chat';

const PROFILE_STORAGE_KEY = 'drift99_profile';
const WORKSPACE_STORAGE_KEY = 'drift99_workspace';

function readWorkspaceSession(): {
  profile: Omit<UserSessionProfile, 'sessionId'> | null;
  inWorkspace: boolean;
} {
  if (typeof window === 'undefined') return { profile: null, inWorkspace: false };
  try {
    const rawProfile = window.sessionStorage.getItem(PROFILE_STORAGE_KEY);
    if (!rawProfile) return { profile: null, inWorkspace: false };
    const validated = validateProfileInput(JSON.parse(rawProfile));
    if (!validated.ok) {
      window.sessionStorage.removeItem(PROFILE_STORAGE_KEY);
      window.sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
      return { profile: null, inWorkspace: false };
    }
    return {
      profile: validated.data,
      inWorkspace: window.sessionStorage.getItem(WORKSPACE_STORAGE_KEY) === 'true',
    };
  } catch {
    return { profile: null, inWorkspace: false };
  }
}

function saveWorkspaceSession(
  profile: Omit<UserSessionProfile, 'sessionId'>,
  inWorkspace: boolean
) {
  try {
    window.sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    window.sessionStorage.setItem(WORKSPACE_STORAGE_KEY, String(inWorkspace));
  } catch {
    // Keep the live chat usable when browser storage is unavailable.
  }
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const chat = useSocketChat();
  const [initialSession] = useState(readWorkspaceSession);
  const [inWorkspace, setInWorkspace] = useState(initialSession.inWorkspace);
  const [activeSection, setActiveSection] = useState<AppSection>('match');
  const [savedDraftProfile, setSavedDraftProfile] = useState<Omit<
    UserSessionProfile,
    'sessionId'
  > | null>(initialSession.profile);
  const [restoredFromRefresh, setRestoredFromRefresh] = useState(
    initialSession.inWorkspace
  );
  const autostartTriggeredRef = useRef(false);
  const resumeAttemptedRef = useRef(false);

  useEffect(() => {
    const updateViewportHeight = () => {
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty(
        '--app-height',
        `${viewportHeight}px`
      );
    };

    updateViewportHeight();
    window.addEventListener('resize', updateViewportHeight);
    window.visualViewport?.addEventListener('resize', updateViewportHeight);

    return () => {
      window.removeEventListener('resize', updateViewportHeight);
      window.visualViewport?.removeEventListener('resize', updateViewportHeight);
      document.documentElement.style.removeProperty('--app-height');
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle(
      'dark',
      theme === 'dark' || (chat.incognito && activeSection === 'match')
    );
  }, [theme, chat.incognito, activeSection]);

  useEffect(() => {
    if (!inWorkspace) return;

    const workspaceHistoryState = { ...window.history.state, drift99Workspace: true };
    window.history.pushState(workspaceHistoryState, '', window.location.href);
  }, [inWorkspace]);

  useEffect(() => {
    const handleHistoryNavigation = () => {
      let workspaceActive = false;
      try {
        workspaceActive =
          window.sessionStorage.getItem(WORKSPACE_STORAGE_KEY) === 'true';
      } catch {
        // Continue with the landing page when browser storage is unavailable.
      }

      if (workspaceActive) {
        window.history.pushState(
          { ...window.history.state, drift99Workspace: true },
          '',
          window.location.href
        );
        return;
      }

      setSavedDraftProfile(null);
      setInWorkspace(false);
      setActiveSection('match');
      setRestoredFromRefresh(false);
    };
    window.addEventListener('popstate', handleHistoryNavigation);
    return () => window.removeEventListener('popstate', handleHistoryNavigation);
  }, []);

  useEffect(() => {
    if (
      !restoredFromRefresh ||
      !savedDraftProfile ||
      !chat.connected ||
      resumeAttemptedRef.current
    ) {
      return;
    }
    resumeAttemptedRef.current = true;
    void chat.resumeSession(savedDraftProfile).then((result) => {
      if (result.ok) setRestoredFromRefresh(false);
    });
  }, [chat.connected, chat.resumeSession, restoredFromRefresh, savedDraftProfile]);

  useEffect(() => {
    if (autostartTriggeredRef.current || !chat.connected) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartTriggeredRef.current = true;
      const autoProfile: Omit<UserSessionProfile, 'sessionId'> = {
        username: generateRandomAlias(),
        age: null,
        gender: 'unspecified',
        interests: [],
      };
      saveWorkspaceSession(autoProfile, true);
      setSavedDraftProfile(autoProfile);
      setInWorkspace(true);
      setActiveSection('match');
      setRestoredFromRefresh(false);
      void chat.startSearching(autoProfile);
    }
  }, [chat]);

  const handleStartChat = async (
    input: Omit<UserSessionProfile, 'sessionId'>,
    destination: 'match' | 'friends' = 'match'
  ) => {
    const result =
      destination === 'friends' ? { ok: true } : await chat.startSearching(input);
    if (!result.ok) return result;

    saveWorkspaceSession(input, true);
    setSavedDraftProfile(input);
    setInWorkspace(true);
    setRestoredFromRefresh(false);
    setActiveSection(destination);

    return result;
  };

  const handleCancelSearch = () => {
    chat.cancelSearching();
  };

  const handleUpdateProfile = async (
    input: Omit<UserSessionProfile, 'sessionId'>
  ) => {
    if (chat.profile && !restoredFromRefresh) {
      const result = await chat.updateProfile(input);
      if (!result.ok) return result;
    }

    saveWorkspaceSession(input, true);
    setSavedDraftProfile(input);
    return { ok: true };
  };

  const handleLogout = () => {
    if (chat.phase === 'matched') {
      chat.endChat();
    } else {
      chat.returnToIdle();
    }
    try {
      window.sessionStorage.removeItem(PROFILE_STORAGE_KEY);
      window.sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      // Keep logout usable when browser storage is unavailable.
    }
    resumeAttemptedRef.current = false;
    setSavedDraftProfile(null);
    setInWorkspace(false);
    setActiveSection('match');
    setRestoredFromRefresh(false);
  };

  const workspaceProfile =
    savedDraftProfile
      ? { sessionId: chat.sessionId, ...savedDraftProfile }
      : chat.profile;

  const handleSearchAgain = async () => {
    if (restoredFromRefresh && savedDraftProfile) {
      const result = await chat.startSearching(savedDraftProfile);
      if (result.ok) setRestoredFromRefresh(false);
      return;
    }
    if (
      (!chat.profile || (chat.phase === 'ended' && chat.roomId === null)) &&
      savedDraftProfile
    ) {
      const result = await chat.startSearching(savedDraftProfile);
      if (result.ok) setRestoredFromRefresh(false);
      return;
    }
    setRestoredFromRefresh(false);
    chat.nextStranger();
  };

  const handleOpenFriendChatFromLanding = (friendId: string) => {
    setActiveSection('friends');
    void chat.openFriendChat(friendId);
  };

  if (inWorkspace && workspaceProfile) {
    return (
      <ChatWorkspace
        theme={theme}
        onToggleTheme={toggleTheme}
        connected={chat.connected}
        phase={chat.phase}
        profile={workspaceProfile}
        workspaceRestored={restoredFromRefresh}
        stats={chat.stats}
        roomId={chat.roomId}
        partner={chat.partner}
        sharedInterests={chat.sharedInterests}
        messages={chat.messages}
        partnerTyping={chat.partnerTyping}
        incognito={chat.incognito}
        incognitoChangedByPartner={chat.incognitoChangedByPartner}
        friendsState={chat.friendsState}
        friendsStateLoaded={chat.friendsStateLoaded}
        partnerFriendStatus={chat.partnerFriendStatus}
        partnerFriendRequestId={chat.partnerFriendRequestId}
        activeSection={activeSection}
        activeFriendChat={chat.activeFriendChat}
        unreadFriendCounts={chat.unreadFriendCounts}
        queuedAt={chat.queuedAt}
        endedNotice={chat.endedNotice}
        rateLimitNotice={chat.rateLimitNotice}
        errorNotice={chat.errorNotice}
        blockedCount={chat.blockedCount}
        blockedUsers={chat.blockedUsers}
        onSelectSection={setActiveSection}
        onOpenFriendChat={chat.openFriendChat}
        onCloseFriendChat={chat.closeFriendChat}
        onSendFriendMessage={chat.sendFriendMessage}
        onSendFriendMedia={chat.sendFriendMedia}
        onNotifyFriendTyping={chat.notifyFriendTyping}
        onViewFriendImage={chat.viewFriendImageOnce}
        onToggleFriendIncognito={chat.setFriendIncognitoMode}
        onRemoveFriend={chat.removeFriend}
        onSendMessage={chat.sendMessage}
        onSendMedia={chat.sendMedia}
        onToggleIncognito={chat.setIncognitoMode}
        onSendFriendRequest={chat.sendFriendRequest}
        onRespondToFriendRequest={chat.respondToFriendRequest}
        onViewImage={chat.viewImageOnce}
        onTyping={chat.notifyTyping}
        onNextStranger={() => void handleSearchAgain()}
        onCancelSearch={handleCancelSearch}
        onLogout={handleLogout}
        onUpdateProfile={handleUpdateProfile}
        onReportBlock={chat.submitReportAndBlock}
        onUnblockUser={chat.unblockUser}
      />
    );
  }

  return (
    <LandingPage
      theme={theme}
      onToggleTheme={toggleTheme}
      initialProfile={savedDraftProfile}
      onStartChat={handleStartChat}
      friendsState={chat.friendsState}
      unreadFriendCounts={chat.unreadFriendCounts}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      onOpenFriendChat={handleOpenFriendChatFromLanding}
      onRespondToFriendRequest={chat.respondToFriendRequest}
      friendsHubNode={
        <FriendsHub
          connected={chat.connected}
          friendsState={chat.friendsState}
          activeFriendChat={chat.activeFriendChat}
          unreadFriendCounts={chat.unreadFriendCounts}
          rateLimitNotice={chat.rateLimitNotice}
          errorNotice={chat.errorNotice}
          onOpenFriendChat={chat.openFriendChat}
          onCloseFriendChat={chat.closeFriendChat}
          onSendFriendMessage={chat.sendFriendMessage}
          onSendFriendMedia={chat.sendFriendMedia}
          onNotifyFriendTyping={chat.notifyFriendTyping}
          onViewFriendImage={chat.viewFriendImageOnce}
          onToggleFriendIncognito={chat.setFriendIncognitoMode}
          onRespondToFriendRequest={chat.respondToFriendRequest}
          onRemoveFriend={chat.removeFriend}
          onGoToMatch={() => setActiveSection('match')}
        />
      }
    />
  );
}
