# NexoraOS Firestore Security Specification

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` belongs strictly to `request.auth.uid == userId` and is never readable or writable by other non-admin users.
2. A `PhoneDirectoryEntry` at `/phoneDirectory/{phoneNumber}` enforces a valid `^0[0-9]{6}$` ID, binds `ownerId == request.auth.uid`, and forbids unauthenticated reads or broad `list` scraping across other users' numbers.
3. `StoreApp` documents at `/storeApps/{appId}` are readable by signed-in verified users, and only admins (`isAdmin()`) may create, update, or delete them.
4. `InstalledApp` documents at `/users/{userId}/installedApps/{appId}` are readable and writable only by `isOwner(userId)` and require the referenced `storeApps/{appId}` document to exist upon creation.
5. `Conversation` documents at `/conversations/{conversationId}` must contain exactly 2 unique participant UIDs (`participants.size() == 2`), and only listed participants can read or write them.
6. `ChatMessage` documents at `/conversations/{conversationId}/messages/{messageId}` inherit participant membership via `get()` on the parent `/conversations/{conversationId}` document (`Master Gate`), enforce `senderId == request.auth.uid` and `createdAt == request.time`, and restrict `audioData` and `textContent` sizes.
7. `/admins/{userId}` can only be read by the owner or an admin and written only by an existing bootstrapped admin.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated read on `/users/u1`**: Missing `request.auth` -> `PERMISSION_DENIED`.
2. **Cross-user read on `/users/u2` by `u1`**: `request.auth.uid != userId` -> `PERMISSION_DENIED`.
3. **Shadow field on `/users/u1` create (`role: 'admin'`)**: Rejected by `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
4. **Username length poisoning on `/users/u1` (`username: 'A'.repeat(100)`)**: Rejected by `username.size() <= 24` -> `PERMISSION_DENIED`.
5. **Phone directory hijack (`/phoneDirectory/0123456` with `ownerId: 'victim'`)**: Rejected by `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
6. **Phone directory mass list scraping (`list /phoneDirectory`)**: Rejected by `resource.data.ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
7. **Non-admin publishing to `/storeApps/evil`**: Rejected by `isAdmin()` -> `PERMISSION_DENIED`.
8. **Installing a non-existent app (`/users/u1/installedApps/fake`)**: Rejected by `exists(/databases/.../storeApps/fake)` -> `PERMISSION_DENIED`.
9. **Spoofed conversation creation without self in `participants`**: Rejected by `request.auth.uid in incoming().participants` -> `PERMISSION_DENIED`.
10. **Reading messages of a conversation you do not belong to**: Rejected by parent `get()` Master Gate -> `PERMISSION_DENIED`.
11. **Spoofed message `senderId` (`senderId: 'otherUser'`)**: Rejected by `incoming().senderId == request.auth.uid` -> `PERMISSION_DENIED`.
12. **Client-forged `createdAt` timestamp on message**: Rejected by `incoming().createdAt == request.time` -> `PERMISSION_DENIED`.
