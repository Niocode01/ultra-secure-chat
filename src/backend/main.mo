import AccessControl "authorization/access-control";


import Map "mo:core/Map";
import Array "mo:core/Array";
import Text "mo:core/Text";
import Principal "mo:core/Principal";
import Time "mo:core/Time";
import Random "mo:base/Random";
import Blob "mo:core/Blob";
import Error "mo:core/Error";









actor {
  // ── Shared error type ────────────────────────────────────────────────────────
  public type AppError = {
    #unauthorized;
    #notFound;
    #invalidInput : Text;
    #messageTooLarge;
    #rateLimitExceeded;
    #vetKDUnavailable : Text;
    #alreadyInitialized;
  };

  // ── Access control state ──────────────────────────────────────────────────────
  let accessControlState = AccessControl.initState();

  public query ({ caller }) func getCallerUserRole() : async AccessControl.UserRole {
    AccessControl.getUserRole(accessControlState, caller);
  };

  public shared ({ caller }) func assignCallerUserRole(user : Principal, role : AccessControl.UserRole) : async () {
    AccessControl.assignRole(accessControlState, caller, user, role);
  };

  public query ({ caller }) func isCallerAdmin() : async Bool {
    AccessControl.isAdmin(accessControlState, caller);
  };

  // ── User profiles ─────────────────────────────────────────────────────────────
  public type UserProfile = {
    name : Text;
  };

  let userProfiles = Map.empty<Principal, UserProfile>();

  public query ({ caller }) func getCallerUserProfile() : async { #ok : ?UserProfile; #err : AppError } {
    if (caller.isAnonymous()) {
      return #err(#unauthorized);
    };
    #ok(userProfiles.get(caller));
  };

  public query ({ caller }) func getUserProfile(user : Principal) : async { #ok : ?UserProfile; #err : AppError } {
    // Any authenticated (non-anonymous) user may fetch another user's public display name.
    if (caller.isAnonymous()) {
      return #err(#unauthorized);
    };
    #ok(userProfiles.get(user));
  };

  public shared ({ caller }) func saveCallerUserProfile(profile : UserProfile) : async { #ok : (); #err : AppError } {
    if (caller.isAnonymous()) {
      return #err(#unauthorized);
    };
    // Auto-promote guests to #user on first profile save so they can use the full app
    if (AccessControl.getUserRole(accessControlState, caller) == #guest) {
      AccessControl.promoteGuest(accessControlState, caller);
    };
    userProfiles.add(caller, profile);
    #ok(());
  };

  // ── Chat room types ───────────────────────────────────────────────────────────
  public type ChatRoom = {
    id : Text;
    creator : Principal;
    participants : [Principal];
    vetkeyDerivationPath : Text;
    sessionSalt : Blob;
    createdAt : Time.Time;
  };

  public type EncryptedMessage = {
    sender : Principal;
    content : Text;
    timestamp : Time.Time;
  };

  // ── Chat room storage ─────────────────────────────────────────────────────────
  let chatRooms = Map.empty<Text, ChatRoom>();
  let roomMessages = Map.empty<Text, [EncryptedMessage]>();

  // ── Direct message storage ────────────────────────────────────────────────────
  let directMessages = Map.empty<Text, [EncryptedMessage]>();

  // ── Notification types ────────────────────────────────────────────────────────
  public type NotificationType = {
    #newMessage;
    #newDirectMessage;
  };

  public type Notification = {
    id : Text;
    user : Principal;
    notificationType : NotificationType;
    message : Text;
    timestamp : Time.Time;
    read : Bool;
  };

  let notifications = Map.empty<Text, Notification>();

  // ── Push subscription types ───────────────────────────────────────────────────
  public type PushSubscription = {
    endpoint : Text;
    owner : ?Principal;
    keys : {
      p256dh : Text;
      auth : Text;
    };
    userAgent : Text;
    platform : Text;
    createdAt : Time.Time;
  };

  let pushSubscriptions = Map.empty<Text, PushSubscription>();

  // ── Constants ─────────────────────────────────────────────────────────────────
  let MAX_MESSAGE_SIZE : Nat = 1_000_000; // 1 MB

  // ── Create Chat Room ──────────────────────────────────────────────────────────
  public shared ({ caller }) func createChatRoom(roomId : Text, vetkeyDerivationPath : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };
    if (roomId.size() == 0) {
      return #err(#invalidInput("Room ID cannot be empty"));
    };
    if (vetkeyDerivationPath.size() == 0) {
      return #err(#invalidInput("Derivation path cannot be empty"));
    };

    let salt = await Random.blob();

    let newRoom : ChatRoom = {
      id = roomId;
      creator = caller;
      participants = [caller];
      vetkeyDerivationPath;
      sessionSalt = salt;
      createdAt = Time.now();
    };

    chatRooms.add(roomId, newRoom);
    roomMessages.add(roomId, []);
    #ok(());
  };

  // ── Join Chat Room ────────────────────────────────────────────────────────────
  public shared ({ caller }) func joinChatRoom(roomId : Text, vetkeyDerivationPath : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };
    if (roomId.size() == 0) {
      return #err(#invalidInput("Room ID cannot be empty"));
    };
    if (vetkeyDerivationPath.size() == 0) {
      return #err(#invalidInput("Derivation path cannot be empty"));
    };

    switch (chatRooms.get(roomId)) {
      case null { #err(#notFound) };
      case (?room) {
        if (room.vetkeyDerivationPath != vetkeyDerivationPath) {
          return #err(#invalidInput("Invalid vetkey derivation path"));
        };

        // Already a participant — idempotent success
        if (room.participants.find(func(p : Principal) : Bool { p == caller }) != null) {
          return #ok(());
        };

        let updatedRoom : ChatRoom = {
          room with
          participants = room.participants.concat([caller]);
        };

        chatRooms.add(roomId, updatedRoom);
        #ok(());
      };
    };
  };

  // ── Send Message to Chat Room ─────────────────────────────────────────────────
  public shared ({ caller }) func sendMessageToRoom(roomId : Text, encryptedContent : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };
    if (encryptedContent.size() > MAX_MESSAGE_SIZE) {
      return #err(#messageTooLarge);
    };

    switch (chatRooms.get(roomId)) {
      case null { #err(#notFound) };
      case (?room) {
        if (room.participants.find(func(p : Principal) : Bool { p == caller }) == null) {
          return #err(#unauthorized);
        };

        let message : EncryptedMessage = {
          sender = caller;
          content = encryptedContent;
          timestamp = Time.now();
        };

        let existing = switch (roomMessages.get(roomId)) {
          case null { [] };
          case (?msgs) { msgs };
        };

        roomMessages.add(roomId, existing.concat([message]));

        for (participant in room.participants.vals()) {
          if (participant != caller) {
            let notifId = roomId # "-" # participant.toText() # "-" # debug_show(Time.now());
            let notification : Notification = {
              id = notifId;
              user = participant;
              notificationType = #newMessage;
              message = "New message in room " # roomId;
              timestamp = Time.now();
              read = false;
            };
            notifications.add(notifId, notification);
          };
        };

        #ok(());
      };
    };
  };

  // ── Get Chat Room Messages ────────────────────────────────────────────────────
  public query ({ caller }) func getRoomMessages(roomId : Text) : async { #ok : [EncryptedMessage]; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    switch (chatRooms.get(roomId)) {
      case null { #err(#notFound) };
      case (?room) {
        if (room.participants.find(func(p : Principal) : Bool { p == caller }) == null) {
          return #err(#unauthorized);
        };

        let msgs = switch (roomMessages.get(roomId)) {
          case null { [] };
          case (?m) { m };
        };
        #ok(msgs);
      };
    };
  };

  // ── Send Direct Message ───────────────────────────────────────────────────────
  public shared ({ caller }) func sendDirectMessage(recipient : Principal, encryptedContent : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };
    if (encryptedContent.size() > MAX_MESSAGE_SIZE) {
      return #err(#messageTooLarge);
    };

    let conversationId = caller.toText() # "-" # recipient.toText();

    let message : EncryptedMessage = {
      sender = caller;
      content = encryptedContent;
      timestamp = Time.now();
    };

    let existing = switch (directMessages.get(conversationId)) {
      case null { [] };
      case (?msgs) { msgs };
    };

    directMessages.add(conversationId, existing.concat([message]));

    let notifId = conversationId # "-" # recipient.toText() # "-" # debug_show(Time.now());
    let notification : Notification = {
      id = notifId;
      user = recipient;
      notificationType = #newDirectMessage;
      message = "New direct message from " # caller.toText();
      timestamp = Time.now();
      read = false;
    };
    notifications.add(notifId, notification);
    #ok(());
  };

  // ── Get Direct Messages ───────────────────────────────────────────────────────
  public query ({ caller }) func getDirectMessages(conversationId : Text) : async { #ok : [EncryptedMessage]; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    // Verify caller is a participant by inspecting stored conversation data.
    // We NEVER trust string-prefix/suffix parsing of the conversationId because
    // a caller named "alice" could supply "alice-fake" and pass a startsWith check.
    //
    // Strategy:
    //   1. Look up the conversation. If it doesn't exist, return empty (no leak).
    //   2. Check if the caller appears as sender in any message — they are a participant.
    //   3. Otherwise, reconstruct both canonical conversationId orderings for the
    //      caller paired with the first message's sender, and verify an exact match.
    //      sendDirectMessage stores the key as: caller.toText() # "-" # recipient.toText()
    //      so only the two real participants will match either ordering.
    switch (directMessages.get(conversationId)) {
      case null { #ok([]) };
      case (?msgs) {
        // Check if caller is a sender
        if (msgs.find(func(m : EncryptedMessage) : Bool { m.sender == caller }) != null) {
          return #ok(msgs);
        };
        // Caller has no messages; check if they are the recipient by reconstructing
        // the exact conversationId from the other participant's principal.
        if (msgs.size() == 0) {
          return #err(#unauthorized);
        };
        let otherText = msgs[0].sender.toText();
        let callerText = caller.toText();
        let isRecipient =
          conversationId == (otherText # "-" # callerText) or
          conversationId == (callerText # "-" # otherText);
        if (not isRecipient) {
          return #err(#unauthorized);
        };
        #ok(msgs);
      };
    };
  };

  // ── Get User Chat Rooms ───────────────────────────────────────────────────────
  public query ({ caller }) func getUserChatRooms() : async { #ok : [ChatRoom]; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let allRooms = chatRooms.values().toArray();
    #ok(allRooms.filter(func(room : ChatRoom) : Bool {
      room.participants.find(func(p : Principal) : Bool { p == caller }) != null
    }));
  };

  // ── Get User Notifications ────────────────────────────────────────────────────
  public query ({ caller }) func getUserNotifications() : async { #ok : [Notification]; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let allNotifications = notifications.values().toArray();
    #ok(allNotifications.filter(func(n : Notification) : Bool { n.user == caller }));
  };

  // ── Mark Notification as Read ─────────────────────────────────────────────────
  public shared ({ caller }) func markNotificationAsRead(notificationId : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    switch (notifications.get(notificationId)) {
      case null { #err(#notFound) };
      case (?notification) {
        if (notification.user != caller) {
          return #err(#unauthorized);
        };
        notifications.add(notificationId, { notification with read = true });
        #ok(());
      };
    };
  };

  // ── Get Unread Notification Count ────────────────────────────────────────────
  public query ({ caller }) func getUnreadNotificationCount() : async { #ok : Nat; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let allNotifications = notifications.values().toArray();
    #ok(allNotifications.filter(func(n : Notification) : Bool {
      n.user == caller and not n.read
    }).size());
  };

  // ── Register Push Subscription ────────────────────────────────────────────────
  public shared ({ caller }) func registerPushSubscription(endpoint : Text, p256dh : Text, auth : Text, userAgent : Text, platform : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let subscription : PushSubscription = {
      endpoint;
      owner = ?caller;
      keys = { p256dh; auth };
      userAgent;
      platform;
      createdAt = Time.now();
    };

    pushSubscriptions.add(endpoint, subscription);
    #ok(());
  };

  // ── Get User Push Subscriptions ───────────────────────────────────────────────
  public query ({ caller }) func getUserPushSubscriptions() : async { #ok : [PushSubscription]; #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let allSubs = pushSubscriptions.values().toArray();
    #ok(allSubs.filter(func(sub : PushSubscription) : Bool {
      sub.owner == ?caller
    }));
  };

  // ── Remove Push Subscription ──────────────────────────────────────────────────
  public shared ({ caller }) func removePushSubscription(endpoint : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    switch (pushSubscriptions.get(endpoint)) {
      case null { #err(#notFound) };
      case (?sub) {
        switch (sub.owner) {
          case (?owner) {
            if (owner != caller) {
              return #err(#unauthorized);
            };
          };
          case null {};
        };
        pushSubscriptions.remove(endpoint);
        #ok(());
      };
    };
  };

  // ── Delete Message ─────────────────────────────────────────────────────────────
  // messageIndex is the 0-based position of the message in the room’s message array.
  // Only the message sender or the room creator can delete a message.
  public shared ({ caller }) func deleteMessage(roomId : Text, messageIndex : Nat) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    let room = switch (chatRooms.get(roomId)) {
      case null { return #err(#notFound) };
      case (?r) { r };
    };

    if (room.participants.find(func(p : Principal) : Bool { p == caller }) == null) {
      return #err(#unauthorized);
    };

    let msgs = switch (roomMessages.get(roomId)) {
      case null { return #err(#notFound) };
      case (?m) { m };
    };

    if (messageIndex >= msgs.size()) {
      return #err(#notFound);
    };

    let targetMsg = msgs[messageIndex];

    if (targetMsg.sender != caller and room.creator != caller) {
      return #err(#unauthorized);
    };

    // Rebuild the array without the target index
    var rebuilt : [EncryptedMessage] = [];
    var i = 0;
    for (m in msgs.values()) {
      if (i != messageIndex) {
        rebuilt := rebuilt.concat([m]);
      };
      i += 1;
    };
    roomMessages.add(roomId, rebuilt);
    #ok(());
  };

  // ── Delete Room ──────────────────────────────────────────────────────────────────
  // Only the room creator can delete a room (removes room + all messages).
  public shared ({ caller }) func deleteRoom(roomId : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    switch (chatRooms.get(roomId)) {
      case null { return #err(#notFound) };
      case (?room) {
        if (room.creator != caller) {
          return #err(#unauthorized);
        };
        chatRooms.remove(roomId);
        roomMessages.remove(roomId);
        #ok(());
      };
    };
  };

  // ── Verify Room Access (identity binding check) ───────────────────────────────
  public query ({ caller }) func verifyRoomAccess(roomId : Text) : async Bool {
    switch (chatRooms.get(roomId)) {
      case null { false };
      case (?room) {
        room.participants.find(func(p : Principal) : Bool { p == caller }) != null
      };
    };
  };

  // ── Get Room Session Salt (participants only — identity binding enforced) ──────
  public query ({ caller }) func getRoomSessionSalt(roomId : Text) : async { #ok : Blob; #err : AppError } {
    switch (chatRooms.get(roomId)) {
      case null { #err(#notFound) };
      case (?room) {
        if (room.participants.find(func(p : Principal) : Bool { p == caller }) == null) {
          #err(#unauthorized)
        } else {
          #ok(room.sessionSalt)
        };
      };
    };
  };

  // ── Rotate Room Session Salt (creator only — forward secrecy) ─────────────────
  public shared ({ caller }) func rotateRoomSessionSalt(roomId : Text) : async { #ok : (); #err : AppError } {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err(#unauthorized);
    };

    switch (chatRooms.get(roomId)) {
      case null { #err(#notFound) };
      case (?room) {
        if (room.creator != caller) {
          return #err(#unauthorized);
        };

        let newSalt = await Random.blob();
        chatRooms.add(roomId, { room with sessionSalt = newSalt });
        #ok(());
      };
    };
  };
  // ── IC Management Canister (vetKD) ────────────────────────────────────────────
  type VetKDKeyId = { curve : { #bls12_381_g2 }; name : Text };
  type VetKDPublicKeyRequest = { canister_id : ?Principal; derivation_path : [Blob]; key_id : VetKDKeyId };
  type VetKDPublicKeyReply = { public_key : Blob };
  type VetKDDeriveKeyRequest = { input : Blob; context : Blob; key_id : VetKDKeyId; transport_public_key : Blob };
  type VetKDDeriveKeyReply = { encrypted_key : Blob };

  let managementCanister = actor "aaaaa-aa" : actor {
    vetkd_public_key : (VetKDPublicKeyRequest) -> async VetKDPublicKeyReply;
    vetkd_derive_key : (VetKDDeriveKeyRequest) -> async VetKDDeriveKeyReply;
  };

  let VETKD_KEY_ID : VetKDKeyId = { curve = #bls12_381_g2; name = "test_key_1" };
  let VETKD_CYCLES : Nat = 26_000_000_000;

  // ── Get vetKD Public Key (no auth required — public verification key) ─────────
  public func getVetKDPublicKey() : async { #ok : Blob; #err : Text } {
    try {
      let request : VetKDPublicKeyRequest = {
        canister_id = null;
        derivation_path = [];
        key_id = VETKD_KEY_ID;
      };
      let reply = await (with cycles = VETKD_CYCLES) managementCanister.vetkd_public_key(request);
      #ok(reply.public_key);
    } catch (e) {
      #err("vetKD unavailable: " # e.message());
    };
  };

  // ── Get Encrypted vetKey for a Room (participants only) ───────────────────────
  public shared ({ caller }) func getEncryptedVetKey(roomId : Text, transportPublicKey : Blob) : async { #ok : Blob; #err : Text } {
    // Capture caller before any await
    let callerPrincipal = caller;

    // Verify caller is an authorized room participant
    switch (chatRooms.get(roomId)) {
      case null { return #err("not_authorized") };
      case (?room) {
        if (room.participants.find(func(p : Principal) : Bool { p == callerPrincipal }) == null) {
          return #err("not_authorized");
        };
      };
    };

    try {
      let request : VetKDDeriveKeyRequest = {
        input = roomId.encodeUtf8();
        context = "ultra_secure_chat_v1_room".encodeUtf8();
        key_id = VETKD_KEY_ID;
        transport_public_key = transportPublicKey;
      };
      let reply = await (with cycles = VETKD_CYCLES) managementCanister.vetkd_derive_key(request);
      #ok(reply.encrypted_key);
    } catch (e) {
      #err("vetKD_unavailable: " # e.message());
    };
  };

  // ── Get Encrypted vetKey for a DM conversation ────────────────────────────────
  // Security: only the caller can derive their own DM key. The caller must be
  // one of the two participants — enforced by construction (caller is always
  // one side) AND by checking that a real DM conversation exists between the two.
  public shared ({ caller }) func getEncryptedDMVetKey(otherPrincipal : Principal, transportPublicKey : Blob) : async { #ok : Blob; #err : Text } {
    // Capture caller before any await
    let callerPrincipal = caller;

    // Disallow self-DM
    if (callerPrincipal == otherPrincipal) {
      return #err("not_authorized");
    };

    // Verify an existing DM conversation between these two participants.
    // sendDirectMessage stores the key as callerText # "-" # recipientText,
    // so we must check both orderings.
    let callerText = callerPrincipal.toText();
    let otherText = otherPrincipal.toText();
    let convId1 = callerText # "-" # otherText;
    let convId2 = otherText # "-" # callerText;
    let hasConversation =
      directMessages.get(convId1) != null or
      directMessages.get(convId2) != null;
    if (not hasConversation) {
      return #err("not_authorized");
    };

    // Build canonical DM input: sort both principals lexicographically
    let callerBlob = callerPrincipal.toBlob();
    let otherBlob = otherPrincipal.toBlob();
    let dmInput : Blob = switch (Blob.compare(callerBlob, otherBlob)) {
      case (#less) {
        let a = callerBlob.toArray();
        let b = otherBlob.toArray();
        Blob.fromArray(a.concat(b));
      };
      case (_) {
        let a = otherBlob.toArray();
        let b = callerBlob.toArray();
        Blob.fromArray(a.concat(b));
      };
    };

    try {
      let request : VetKDDeriveKeyRequest = {
        input = dmInput;
        context = "ultra_secure_chat_v1_dm".encodeUtf8();
        key_id = VETKD_KEY_ID;
        transport_public_key = transportPublicKey;
      };
      let reply = await (with cycles = VETKD_CYCLES) managementCanister.vetkd_derive_key(request);
      #ok(reply.encrypted_key);
    } catch (e) {
      #err("vetKD_unavailable: " # e.message());
    };
  };
};
