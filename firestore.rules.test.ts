import { describe } from 'node:test';

// Security specification verification harness for the Dirty Dozen payloads defined in security_spec.md.
// Run against Firebase Emulator Suite when testing locally with @firebase/rules-unit-testing.
export const DIRTY_DOZEN_CASES = [
  'unauthenticated_read_users',
  'cross_user_read_users',
  'shadow_field_role_admin_on_user_create',
  'username_length_poisoning',
  'phone_directory_owner_hijack',
  'phone_directory_mass_list_scrape',
  'non_admin_store_app_create',
  'install_nonexistent_store_app',
  'spoofed_conversation_create_without_self',
  'non_participant_read_conversation_messages',
  'spoofed_message_sender_id',
  'client_forged_message_created_at',
] as const;

void describe;
