export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      campuses: {
        Row: {
          created_at: string;
          email_domains: string[];
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_domains: string[];
          id?: string;
          is_active?: boolean;
          name: string;
          slug: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email_domains?: string[];
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cashouts: {
        Row: {
          amount_cents: number;
          created_at: string;
          failure_message: string | null;
          id: string;
          status: Database['public']['Enums']['cashout_status'];
          stripe_payout_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          status?: Database['public']['Enums']['cashout_status'];
          stripe_payout_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          status?: Database['public']['Enums']['cashout_status'];
          stripe_payout_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cashouts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      categories: {
        Row: {
          created_at: string;
          icon: string;
          id: string;
          is_active: boolean;
          kind: Database['public']['Enums']['listing_kind'];
          name: string;
          slug: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          icon: string;
          id?: string;
          is_active?: boolean;
          kind: Database['public']['Enums']['listing_kind'];
          name: string;
          slug: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          icon?: string;
          id?: string;
          is_active?: boolean;
          kind?: Database['public']['Enums']['listing_kind'];
          name?: string;
          slug?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      conversations: {
        Row: {
          buyer_id: string;
          buyer_last_read_at: string | null;
          buyer_unread_count: number;
          campus_id: string;
          created_at: string;
          id: string;
          last_message_at: string | null;
          last_message_preview: string | null;
          last_message_sender_id: string | null;
          listing_id: string;
          seller_id: string;
          seller_last_read_at: string | null;
          seller_unread_count: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          buyer_id: string;
          buyer_last_read_at?: string | null;
          buyer_unread_count?: number;
          campus_id: string;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          last_message_sender_id?: string | null;
          listing_id: string;
          seller_id: string;
          seller_last_read_at?: string | null;
          seller_unread_count?: number;
          updated_at?: string;
        };
        Update: {
          buyer_id?: string;
          buyer_last_read_at?: string | null;
          buyer_unread_count?: number;
          campus_id?: string;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          last_message_sender_id?: string | null;
          listing_id?: string;
          seller_id?: string;
          seller_last_read_at?: string | null;
          seller_unread_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'conversations_buyer_id_fkey';
            columns: ['buyer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      disputes: {
        Row: {
          created_at: string;
          details: string;
          id: string;
          opened_by: string;
          order_id: string;
          reason: Database['public']['Enums']['dispute_reason'];
          resolution: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details: string;
          id?: string;
          opened_by: string;
          order_id: string;
          reason: Database['public']['Enums']['dispute_reason'];
          resolution?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          details?: string;
          id?: string;
          opened_by?: string;
          order_id?: string;
          reason?: Database['public']['Enums']['dispute_reason'];
          resolution?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'disputes_opened_by_fkey';
            columns: ['opened_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'disputes_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: true;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'disputes_resolved_by_fkey';
            columns: ['resolved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      favorites: {
        Row: {
          created_at: string;
          listing_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          listing_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          listing_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'favorites_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'favorites_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      fee_schedules: {
        Row: {
          buyer_fee_bps: number;
          buyer_fee_fixed_cents: number;
          campus_id: string;
          created_at: string;
          effective_from: string;
          id: string;
          promo_fee_bps: number;
          protection_hours: number;
        };
        ComputedFields: never;
        Insert: {
          buyer_fee_bps: number;
          buyer_fee_fixed_cents: number;
          campus_id: string;
          created_at?: string;
          effective_from?: string;
          id?: string;
          promo_fee_bps: number;
          protection_hours?: number;
        };
        Update: {
          buyer_fee_bps?: number;
          buyer_fee_fixed_cents?: number;
          campus_id?: string;
          created_at?: string;
          effective_from?: string;
          id?: string;
          promo_fee_bps?: number;
          protection_hours?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'fee_schedules_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
        ];
      };
      ledger_entries: {
        Row: {
          amount_cents: number;
          created_at: string;
          id: number;
          kind: Database['public']['Enums']['ledger_kind'];
          order_id: string | null;
          stripe_object_id: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          id?: never;
          kind: Database['public']['Enums']['ledger_kind'];
          order_id?: string | null;
          stripe_object_id: string;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          id?: never;
          kind?: Database['public']['Enums']['ledger_kind'];
          order_id?: string | null;
          stripe_object_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ledger_entries_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      listing_flags: {
        Row: {
          campus_id: string;
          categories: string[];
          created_at: string;
          id: string;
          listing_id: string;
          matches: string[];
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          campus_id: string;
          categories: string[];
          created_at?: string;
          id?: string;
          listing_id: string;
          matches: string[];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          campus_id?: string;
          categories?: string[];
          created_at?: string;
          id?: string;
          listing_id?: string;
          matches?: string[];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'listing_flags_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'listing_flags_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'listing_flags_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      listing_media: {
        Row: {
          created_at: string;
          height: number | null;
          id: string;
          listing_id: string;
          path: string;
          position: number;
          thumb_path: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          height?: number | null;
          id?: string;
          listing_id: string;
          path: string;
          position?: number;
          thumb_path: string;
          width?: number | null;
        };
        Update: {
          created_at?: string;
          height?: number | null;
          id?: string;
          listing_id?: string;
          path?: string;
          position?: number;
          thumb_path?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'listing_media_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
        ];
      };
      listings: {
        Row: {
          bumped_at: string | null;
          campus_id: string;
          category_id: string;
          condition: Database['public']['Enums']['item_condition'] | null;
          cover_thumb_path: string | null;
          created_at: string;
          description: string;
          duration_minutes: number | null;
          favorites_count: number;
          id: string;
          kind: Database['public']['Enums']['listing_kind'];
          location_note: string | null;
          negotiable: boolean;
          photo_count: number;
          price_cents: number;
          price_unit: Database['public']['Enums']['price_unit'];
          published_at: string | null;
          quantity: number;
          removal_kind: string | null;
          removed_at: string | null;
          removed_reason: string | null;
          search: unknown;
          seller_id: string;
          shop_id: string | null;
          sold_at: string | null;
          status: Database['public']['Enums']['listing_status'];
          status_before_removal: Database['public']['Enums']['listing_status'] | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bumped_at?: string | null;
          campus_id?: string;
          category_id: string;
          condition?: Database['public']['Enums']['item_condition'] | null;
          cover_thumb_path?: string | null;
          created_at?: string;
          description?: string;
          duration_minutes?: number | null;
          favorites_count?: number;
          id?: string;
          kind: Database['public']['Enums']['listing_kind'];
          location_note?: string | null;
          negotiable?: boolean;
          photo_count?: number;
          price_cents: number;
          price_unit?: Database['public']['Enums']['price_unit'];
          published_at?: string | null;
          quantity?: number;
          removal_kind?: string | null;
          removed_at?: string | null;
          removed_reason?: string | null;
          search?: unknown;
          seller_id?: string;
          shop_id?: string | null;
          sold_at?: string | null;
          status?: Database['public']['Enums']['listing_status'];
          status_before_removal?: Database['public']['Enums']['listing_status'] | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          bumped_at?: string | null;
          campus_id?: string;
          category_id?: string;
          condition?: Database['public']['Enums']['item_condition'] | null;
          cover_thumb_path?: string | null;
          created_at?: string;
          description?: string;
          duration_minutes?: number | null;
          favorites_count?: number;
          id?: string;
          kind?: Database['public']['Enums']['listing_kind'];
          location_note?: string | null;
          negotiable?: boolean;
          photo_count?: number;
          price_cents?: number;
          price_unit?: Database['public']['Enums']['price_unit'];
          published_at?: string | null;
          quantity?: number;
          removal_kind?: string | null;
          removed_at?: string | null;
          removed_reason?: string | null;
          search?: unknown;
          seller_id?: string;
          shop_id?: string | null;
          sold_at?: string | null;
          status?: Database['public']['Enums']['listing_status'];
          status_before_removal?: Database['public']['Enums']['listing_status'] | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'listings_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'listings_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'listings_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'listings_shop_id_fkey';
            columns: ['shop_id'];
            isOneToOne: false;
            referencedRelation: 'shops';
            referencedColumns: ['id'];
          },
        ];
      };
      meetup_spots: {
        Row: {
          campus_id: string;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          latitude: number | null;
          longitude: number | null;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          campus_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          latitude?: number | null;
          longitude?: number | null;
          name: string;
          sort_order?: number;
        };
        Update: {
          campus_id?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          latitude?: number | null;
          longitude?: number | null;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'meetup_spots_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          body: string | null;
          conversation_id: string;
          created_at: string;
          id: string;
          image_height: number | null;
          image_path: string | null;
          image_width: number | null;
          kind: Database['public']['Enums']['message_kind'];
          meta: Json | null;
          offer_id: string | null;
          safety_flag: boolean;
          sender_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          conversation_id: string;
          created_at?: string;
          id?: string;
          image_height?: number | null;
          image_path?: string | null;
          image_width?: number | null;
          kind?: Database['public']['Enums']['message_kind'];
          meta?: Json | null;
          offer_id?: string | null;
          safety_flag?: boolean;
          sender_id?: string | null;
        };
        Update: {
          body?: string | null;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          image_height?: number | null;
          image_path?: string | null;
          image_width?: number | null;
          kind?: Database['public']['Enums']['message_kind'];
          meta?: Json | null;
          offer_id?: string | null;
          safety_flag?: boolean;
          sender_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_offer_id_fkey';
            columns: ['offer_id'];
            isOneToOne: false;
            referencedRelation: 'offers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      moderation_actions: {
        Row: {
          action: string;
          actor_id: string | null;
          campus_id: string | null;
          created_at: string;
          data: NonNullable<Json>;
          id: number;
          listing_id: string | null;
          message_id: string | null;
          order_id: string | null;
          reason: string | null;
          report_id: string | null;
          target_user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          campus_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: never;
          listing_id?: string | null;
          message_id?: string | null;
          order_id?: string | null;
          reason?: string | null;
          report_id?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          campus_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: never;
          listing_id?: string | null;
          message_id?: string | null;
          order_id?: string | null;
          reason?: string | null;
          report_id?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'moderation_actions_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_report_id_fkey';
            columns: ['report_id'];
            isOneToOne: false;
            referencedRelation: 'reports';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'moderation_actions_target_user_id_fkey';
            columns: ['target_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          kind: Database['public']['Enums']['notification_kind'];
          push_attempted_at: string | null;
          push_attempts: number;
          push_error: string | null;
          push_status: string;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind: Database['public']['Enums']['notification_kind'];
          push_attempted_at?: string | null;
          push_attempts?: number;
          push_error?: string | null;
          push_status?: string;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind?: Database['public']['Enums']['notification_kind'];
          push_attempted_at?: string | null;
          push_attempts?: number;
          push_error?: string | null;
          push_status?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      offers: {
        Row: {
          accepted_time: string | null;
          amount_cents: number;
          conversation_id: string;
          created_at: string;
          created_by: string;
          expires_at: string;
          id: string;
          listing_id: string;
          parent_offer_id: string | null;
          proposed_times: string[] | null;
          quantity: number;
          responded_at: string | null;
          status: Database['public']['Enums']['offer_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_time?: string | null;
          amount_cents: number;
          conversation_id: string;
          created_at?: string;
          created_by: string;
          expires_at?: string;
          id?: string;
          listing_id: string;
          parent_offer_id?: string | null;
          proposed_times?: string[] | null;
          quantity?: number;
          responded_at?: string | null;
          status?: Database['public']['Enums']['offer_status'];
          updated_at?: string;
        };
        Update: {
          accepted_time?: string | null;
          amount_cents?: number;
          conversation_id?: string;
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          id?: string;
          listing_id?: string;
          parent_offer_id?: string | null;
          proposed_times?: string[] | null;
          quantity?: number;
          responded_at?: string | null;
          status?: Database['public']['Enums']['offer_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'offers_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'offers_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'offers_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'offers_parent_offer_id_fkey';
            columns: ['parent_offer_id'];
            isOneToOne: false;
            referencedRelation: 'offers';
            referencedColumns: ['id'];
          },
        ];
      };
      order_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          data: NonNullable<Json>;
          event: string;
          id: number;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          event: string;
          id?: never;
          order_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          event?: string;
          id?: never;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_events_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_events_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      order_secrets: {
        Row: {
          created_at: string;
          handoff_code: string;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          handoff_code: string;
          order_id: string;
        };
        Update: {
          created_at?: string;
          handoff_code?: string;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_secrets_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: true;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      orders: {
        Row: {
          buyer_fee_cents: number;
          buyer_id: string;
          campus_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          conversation_id: string | null;
          created_at: string;
          handed_off_at: string | null;
          handoff_attempts: number;
          handoff_due_at: string | null;
          handoff_locked: boolean;
          id: string;
          item_cents: number;
          kind: Database['public']['Enums']['listing_kind'];
          listing_id: string;
          meetup_spot_id: string | null;
          offer_id: string | null;
          paid_at: string | null;
          payment_cancelled_at: string | null;
          payment_due_at: string;
          promo_fee_cents: number;
          promotion_id: string | null;
          protection_ends_at: string | null;
          protection_hours: number;
          quantity: number;
          refund_cents: number | null;
          refund_issued_at: string | null;
          refunded_at: string | null;
          released_at: string | null;
          scheduled_at: string | null;
          seller_id: string;
          seller_payout_cents: number | null;
          seller_refund_cents: number;
          status: Database['public']['Enums']['order_status'];
          stripe_charge_id: string | null;
          stripe_payment_intent_id: string | null;
          stripe_refund_id: string | null;
          stripe_transfer_id: string | null;
          title: string;
          total_cents: number | null;
          transferred_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          buyer_fee_cents: number;
          buyer_id: string;
          campus_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          handed_off_at?: string | null;
          handoff_attempts?: number;
          handoff_due_at?: string | null;
          handoff_locked?: boolean;
          id?: string;
          item_cents: number;
          kind: Database['public']['Enums']['listing_kind'];
          listing_id: string;
          meetup_spot_id?: string | null;
          offer_id?: string | null;
          paid_at?: string | null;
          payment_cancelled_at?: string | null;
          payment_due_at: string;
          promo_fee_cents?: number;
          promotion_id?: string | null;
          protection_ends_at?: string | null;
          protection_hours: number;
          quantity: number;
          refund_cents?: number | null;
          refund_issued_at?: string | null;
          refunded_at?: string | null;
          released_at?: string | null;
          scheduled_at?: string | null;
          seller_id: string;
          seller_payout_cents?: never;
          seller_refund_cents?: number;
          status?: Database['public']['Enums']['order_status'];
          stripe_charge_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_refund_id?: string | null;
          stripe_transfer_id?: string | null;
          title: string;
          total_cents?: never;
          transferred_at?: string | null;
          updated_at?: string;
        };
        Update: {
          buyer_fee_cents?: number;
          buyer_id?: string;
          campus_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          handed_off_at?: string | null;
          handoff_attempts?: number;
          handoff_due_at?: string | null;
          handoff_locked?: boolean;
          id?: string;
          item_cents?: number;
          kind?: Database['public']['Enums']['listing_kind'];
          listing_id?: string;
          meetup_spot_id?: string | null;
          offer_id?: string | null;
          paid_at?: string | null;
          payment_cancelled_at?: string | null;
          payment_due_at?: string;
          promo_fee_cents?: number;
          promotion_id?: string | null;
          protection_ends_at?: string | null;
          protection_hours?: number;
          quantity?: number;
          refund_cents?: number | null;
          refund_issued_at?: string | null;
          refunded_at?: string | null;
          released_at?: string | null;
          scheduled_at?: string | null;
          seller_id?: string;
          seller_payout_cents?: never;
          seller_refund_cents?: number;
          status?: Database['public']['Enums']['order_status'];
          stripe_charge_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_refund_id?: string | null;
          stripe_transfer_id?: string | null;
          title?: string;
          total_cents?: never;
          transferred_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'orders_buyer_id_fkey';
            columns: ['buyer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_meetup_spot_id_fkey';
            columns: ['meetup_spot_id'];
            isOneToOne: false;
            referencedRelation: 'meetup_spots';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_offer_id_fkey';
            columns: ['offer_id'];
            isOneToOne: false;
            referencedRelation: 'offers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_promotion_id_fkey';
            columns: ['promotion_id'];
            isOneToOne: false;
            referencedRelation: 'promotions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          campus_id: string | null;
          created_at: string;
          deleted_at: string | null;
          display_name: string;
          grad_year: number | null;
          id: string;
          onboarded_at: string | null;
          rating_avg: number;
          rating_count: number;
          role: Database['public']['Enums']['app_role'];
          sales_count: number;
          status: Database['public']['Enums']['account_status'];
          updated_at: string;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          bio?: string | null;
          campus_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          display_name: string;
          grad_year?: number | null;
          id: string;
          onboarded_at?: string | null;
          rating_avg?: number;
          rating_count?: number;
          role?: Database['public']['Enums']['app_role'];
          sales_count?: number;
          status?: Database['public']['Enums']['account_status'];
          updated_at?: string;
          username?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string | null;
          campus_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          display_name?: string;
          grad_year?: number | null;
          id?: string;
          onboarded_at?: string | null;
          rating_avg?: number;
          rating_count?: number;
          role?: Database['public']['Enums']['app_role'];
          sales_count?: number;
          status?: Database['public']['Enums']['account_status'];
          updated_at?: string;
          username?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
        ];
      };
      prohibited_terms: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          is_active: boolean;
          pattern: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          pattern: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          pattern?: string;
        };
        Relationships: [];
      };
      promotions: {
        Row: {
          campus_id: string;
          clicks: number;
          created_at: string;
          ended_at: string | null;
          ends_at: string;
          id: string;
          impressions: number;
          listing_id: string;
          rate_bps: number;
          seller_id: string;
          starts_at: string;
          status: Database['public']['Enums']['promotion_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          campus_id: string;
          clicks?: number;
          created_at?: string;
          ended_at?: string | null;
          ends_at: string;
          id?: string;
          impressions?: number;
          listing_id: string;
          rate_bps: number;
          seller_id: string;
          starts_at?: string;
          status?: Database['public']['Enums']['promotion_status'];
          updated_at?: string;
        };
        Update: {
          campus_id?: string;
          clicks?: number;
          created_at?: string;
          ended_at?: string | null;
          ends_at?: string;
          id?: string;
          impressions?: number;
          listing_id?: string;
          rate_bps?: number;
          seller_id?: string;
          starts_at?: string;
          status?: Database['public']['Enums']['promotion_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'promotions_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'promotions_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'promotions_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      push_tokens: {
        Row: {
          created_at: string;
          last_seen_at: string;
          platform: Database['public']['Enums']['push_platform'];
          token: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_seen_at?: string;
          platform: Database['public']['Enums']['push_platform'];
          token: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          last_seen_at?: string;
          platform?: Database['public']['Enums']['push_platform'];
          token?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      reports: {
        Row: {
          campus_id: string | null;
          conversation_id: string | null;
          created_at: string;
          details: string | null;
          id: string;
          listing_id: string | null;
          message_id: string | null;
          reason: Database['public']['Enums']['report_reason'];
          reported_user_id: string | null;
          reporter_id: string;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: Database['public']['Enums']['report_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          campus_id?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          listing_id?: string | null;
          message_id?: string | null;
          reason: Database['public']['Enums']['report_reason'];
          reported_user_id?: string | null;
          reporter_id: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database['public']['Enums']['report_status'];
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          listing_id?: string | null;
          message_id?: string | null;
          reason?: Database['public']['Enums']['report_reason'];
          reported_user_id?: string | null;
          reporter_id?: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database['public']['Enums']['report_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reports_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_listing_id_fkey';
            columns: ['listing_id'];
            isOneToOne: false;
            referencedRelation: 'listings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reported_user_id_fkey';
            columns: ['reported_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_resolved_by_fkey';
            columns: ['resolved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      reviews: {
        Row: {
          body: string | null;
          by_buyer: boolean;
          campus_id: string;
          created_at: string;
          id: string;
          order_id: string;
          rating: number;
          reviewee_id: string;
          reviewer_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          by_buyer: boolean;
          campus_id: string;
          created_at?: string;
          id?: string;
          order_id: string;
          rating: number;
          reviewee_id: string;
          reviewer_id: string;
        };
        Update: {
          body?: string | null;
          by_buyer?: boolean;
          campus_id?: string;
          created_at?: string;
          id?: string;
          order_id?: string;
          rating?: number;
          reviewee_id?: string;
          reviewer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reviews_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_reviewee_id_fkey';
            columns: ['reviewee_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_reviewer_id_fkey';
            columns: ['reviewer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      seller_accounts: {
        Row: {
          created_at: string;
          details_submitted: boolean;
          payouts_enabled: boolean;
          requirements_due: string[];
          stripe_account_id: string;
          transfers_enabled: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details_submitted?: boolean;
          payouts_enabled?: boolean;
          requirements_due?: string[];
          stripe_account_id: string;
          transfers_enabled?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          details_submitted?: boolean;
          payouts_enabled?: boolean;
          requirements_due?: string[];
          stripe_account_id?: string;
          transfers_enabled?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'seller_accounts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shops: {
        Row: {
          about: string | null;
          banner_path: string | null;
          campus_id: string;
          created_at: string;
          id: string;
          is_active: boolean;
          logo_path: string | null;
          name: string;
          owner_id: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          about?: string | null;
          banner_path?: string | null;
          campus_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          logo_path?: string | null;
          name: string;
          owner_id?: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          about?: string | null;
          banner_path?: string | null;
          campus_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          logo_path?: string | null;
          name?: string;
          owner_id?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shops_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shops_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      signup_allowlist: {
        Row: {
          campus_id: string | null;
          created_at: string;
          email: string;
          note: string | null;
          password_sign_in: boolean;
          role: Database['public']['Enums']['app_role'];
        };
        ComputedFields: never;
        Insert: {
          campus_id?: string | null;
          created_at?: string;
          email: string;
          note?: string | null;
          password_sign_in?: boolean;
          role?: Database['public']['Enums']['app_role'];
        };
        Update: {
          campus_id?: string | null;
          created_at?: string;
          email?: string;
          note?: string | null;
          password_sign_in?: boolean;
          role?: Database['public']['Enums']['app_role'];
        };
        Relationships: [
          {
            foreignKeyName: 'signup_allowlist_campus_id_fkey';
            columns: ['campus_id'];
            isOneToOne: false;
            referencedRelation: 'campuses';
            referencedColumns: ['id'];
          },
        ];
      };
      stripe_events: {
        Row: {
          id: string;
          received_at: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          received_at?: string;
          type: string;
        };
        Update: {
          id?: string;
          received_at?: string;
          type?: string;
        };
        Relationships: [];
      };
      waitlist: {
        Row: {
          created_at: string;
          domain: string;
          email: string;
          id: string;
          school_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          domain: string;
          email: string;
          id?: string;
          school_name?: string | null;
        };
        Update: {
          created_at?: string;
          domain?: string;
          email?: string;
          id?: string;
          school_name?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      account_deletion_blockers: { Args: Record<PropertyKey, never>; Returns: string[] };
      account_files: {
        Args: { p_user_id: string };
        Returns: {
          bucket_id: string;
          name: string;
        }[];
      };
      admin_close_chargeback: {
        Args: { p_note?: string; p_order_id: string; p_outcome: string };
        Returns: Database['public']['Enums']['order_status'];
      };
      admin_refund_order: {
        Args: { p_note?: string; p_order_id: string };
        Returns: Database['public']['Enums']['order_status'];
      };
      admin_resolve_dispute: {
        Args: {
          p_note?: string;
          p_order_id: string;
          p_refund_cents?: number;
          p_resolution: string;
        };
        Returns: Database['public']['Enums']['order_status'];
      };
      admin_save_campus: {
        Args: {
          p_campus_id: string;
          p_email_domains: string[];
          p_is_active: boolean;
          p_name: string;
          p_slug: string;
          p_timezone: string;
        };
        Returns: string;
      };
      admin_set_fees: {
        Args: {
          p_buyer_fee_bps: number;
          p_buyer_fee_fixed_cents: number;
          p_campus_id: string;
          p_promo_fee_bps: number;
          p_protection_hours: number;
        };
        Returns: string;
      };
      advance_orders: {
        Args: Record<PropertyKey, never>;
        Returns: {
          action: string;
          amount_cents: number;
          charge_id: string;
          destination: string;
          order_id: string;
          payment_intent_id: string;
        }[];
      };
      attach_payment_intent: {
        Args: { p_order_id: string; p_payment_intent_id: string };
        Returns: undefined;
      };
      auth_app_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Enums']['app_role'];
      };
      auth_campus_id: { Args: Record<PropertyKey, never>; Returns: string };
      begin_cashout: {
        Args: { p_cleared_cents: number; p_user_id: string };
        Returns: {
          amount_cents: number;
          cashout_id: string;
          stripe_account_id: string;
        }[];
      };
      block_user: { Args: { p_user_id: string }; Returns: undefined };
      buyer_fee_cents: {
        Args: { p_bps: number; p_fixed_cents: number; p_item_cents: number };
        Returns: number;
      };
      campus_id_for_email: { Args: { p_email: string }; Returns: string };
      cancel_order: {
        Args: { p_order_id: string };
        Returns: Database['public']['Enums']['order_status'];
      };
      check_email_domain: { Args: { p_email: string }; Returns: Json };
      claim_push_notifications: {
        Args: { p_ids?: string[]; p_limit?: number };
        Returns: {
          body: string;
          data: Json;
          id: string;
          kind: Database['public']['Enums']['notification_kind'];
          title: string;
          tokens: string[];
          user_id: string;
        }[];
      };
      complete_onboarding: {
        Args: { p_display_name: string; p_grad_year?: number; p_username: string };
        Returns: {
          avatar_path: string | null;
          bio: string | null;
          campus_id: string | null;
          created_at: string;
          deleted_at: string | null;
          display_name: string;
          grad_year: number | null;
          id: string;
          onboarded_at: string | null;
          rating_avg: number;
          rating_count: number;
          role: Database['public']['Enums']['app_role'];
          sales_count: number;
          status: Database['public']['Enums']['account_status'];
          updated_at: string;
          username: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'profiles';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      confirm_handoff: { Args: { p_code: string; p_order_id: string }; Returns: Json };
      confirm_received: { Args: { p_order_id: string }; Returns: undefined };
      create_order: { Args: { p_listing_id: string; p_quantity?: number }; Returns: string };
      custom_access_token_hook: { Args: { event: Json }; Returns: Json };
      delete_account_data: { Args: { p_user_id: string }; Returns: undefined };
      email_domain: { Args: { p_email: string }; Returns: string };
      finish_cashout: {
        Args: { p_cashout_id: string; p_failure_message?: string; p_payout_id: string };
        Returns: undefined;
      };
      finish_push_notifications: {
        Args: { p_dead_tokens?: string[]; p_results: Json };
        Returns: undefined;
      };
      format_meetup_time: { Args: { p_time: string; p_timezone: string }; Returns: string };
      format_usd: { Args: { p_cents: number }; Returns: string };
      hook_before_user_created: { Args: { event: Json }; Returns: Json };
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_api_request: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      join_waitlist: { Args: { p_email: string; p_school_name?: string }; Returns: undefined };
      listed_total_cents: {
        Args: {
          p_duration_minutes: number;
          p_kind: Database['public']['Enums']['listing_kind'];
          p_price_cents: number;
          p_price_unit: Database['public']['Enums']['price_unit'];
          p_quantity: number;
        };
        Returns: number;
      };
      listing_search_vector: {
        Args: { p_category_id: string; p_description: string; p_title: string };
        Returns: unknown;
      };
      make_offer: {
        Args: {
          p_amount_cents: number;
          p_conversation_id: string;
          p_proposed_times?: string[];
          p_quantity?: number;
        };
        Returns: string;
      };
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: undefined };
      mark_order_paid: {
        Args: {
          p_amount_cents: number;
          p_charge_id: string;
          p_order_id: string;
          p_payment_intent_id: string;
        };
        Returns: string;
      };
      mark_read: { Args: { p_conversation_id: string }; Returns: undefined };
      mentions_off_app_contact: { Args: { p_text: string }; Returns: boolean };
      my_account_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          changed_at: string;
          reason: string;
          status: Database['public']['Enums']['account_status'];
        }[];
      };
      my_blocked_users: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_path: string;
          blocked_at: string;
          display_name: string;
          user_id: string;
          username: string;
        }[];
      };
      my_conversations: {
        Args: { p_before?: string; p_conversation_id?: string; p_limit?: number };
        Returns: {
          created_at: string;
          id: string;
          is_blocked: boolean;
          is_seller: boolean;
          last_message_at: string;
          last_message_preview: string;
          last_message_sender_id: string;
          listing_cover_thumb_path: string;
          listing_duration_minutes: number;
          listing_id: string;
          listing_kind: Database['public']['Enums']['listing_kind'];
          listing_negotiable: boolean;
          listing_price_cents: number;
          listing_price_unit: Database['public']['Enums']['price_unit'];
          listing_quantity: number;
          listing_status: Database['public']['Enums']['listing_status'];
          listing_title: string;
          other_avatar_path: string;
          other_display_name: string;
          other_last_read_at: string;
          other_user_id: string;
          other_username: string;
          unread_count: number;
        }[];
      };
      my_earnings: {
        Args: Record<PropertyKey, never>;
        Returns: {
          available_cents: number;
          cashed_out_cents: number;
          cashing_out_cents: number;
          details_submitted: boolean;
          has_account: boolean;
          held_cents: number;
          payouts_enabled: boolean;
          pending_cents: number;
        }[];
      };
      my_orders: {
        Args: {
          p_before?: string;
          p_conversation_id?: string;
          p_limit?: number;
          p_open?: boolean;
          p_order_id?: string;
        };
        Returns: {
          buyer_fee_cents: number;
          cancel_reason: string;
          cancelled_at: string;
          conversation_id: string;
          created_at: string;
          dispute_reason: Database['public']['Enums']['dispute_reason'];
          dispute_status: string;
          handed_off_at: string;
          handoff_attempts: number;
          handoff_due_at: string;
          handoff_locked: boolean;
          id: string;
          is_seller: boolean;
          item_cents: number;
          kind: Database['public']['Enums']['listing_kind'];
          listing_cover_thumb_path: string;
          listing_id: string;
          meetup_spot_id: string;
          meetup_spot_name: string;
          my_rating: number;
          offer_id: string;
          other_avatar_path: string;
          other_display_name: string;
          other_user_id: string;
          other_username: string;
          paid_at: string;
          payment_due_at: string;
          promo_fee_cents: number;
          protection_ends_at: string;
          protection_hours: number;
          quantity: number;
          refund_cents: number;
          refund_issued_at: string;
          refunded_at: string;
          released_at: string;
          scheduled_at: string;
          seller_payout_cents: number;
          status: Database['public']['Enums']['order_status'];
          title: string;
          total_cents: number;
          transferred_at: string;
          updated_at: string;
        }[];
      };
      open_dispute: {
        Args: {
          p_details: string;
          p_order_id: string;
          p_reason: Database['public']['Enums']['dispute_reason'];
        };
        Returns: string;
      };
      pending_stripe_actions: {
        Args: { p_order_id?: string; p_seller_id?: string };
        Returns: {
          action: string;
          amount_cents: number;
          charge_id: string;
          destination: string;
          order_id: string;
          payment_intent_id: string;
        }[];
      };
      promote_listing: { Args: { p_listing_id: string }; Returns: string };
      promoted_listings: {
        Args: {
          p_category_id?: string;
          p_conditions?: Database['public']['Enums']['item_condition'][];
          p_kind?: Database['public']['Enums']['listing_kind'];
          p_limit?: number;
          p_max_price_cents?: number;
          p_min_price_cents?: number;
          p_query?: string;
        };
        Returns: {
          bumped_at: string | null;
          campus_id: string;
          category_id: string;
          condition: Database['public']['Enums']['item_condition'] | null;
          cover_thumb_path: string | null;
          created_at: string;
          description: string;
          duration_minutes: number | null;
          favorites_count: number;
          id: string;
          kind: Database['public']['Enums']['listing_kind'];
          location_note: string | null;
          negotiable: boolean;
          photo_count: number;
          price_cents: number;
          price_unit: Database['public']['Enums']['price_unit'];
          published_at: string | null;
          quantity: number;
          removal_kind: string | null;
          removed_at: string | null;
          removed_reason: string | null;
          search: unknown;
          seller_id: string;
          shop_id: string | null;
          sold_at: string | null;
          status: Database['public']['Enums']['listing_status'];
          status_before_removal: Database['public']['Enums']['listing_status'] | null;
          title: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'listings';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      promotion_quote: {
        Args: { p_listing_id: string };
        Returns: {
          days: number;
          fee_cents: number;
          rate_bps: number;
        }[];
      };
      quote_checkout: {
        Args: { p_listing_id: string; p_quantity?: number };
        Returns: {
          buyer_fee_cents: number;
          item_cents: number;
          protection_hours: number;
          total_cents: number;
        }[];
      };
      record_chargeback: {
        Args: { p_amount_cents: number; p_dispute_id: string; p_order_id: string };
        Returns: undefined;
      };
      record_payment_cancelled: { Args: { p_order_id: string }; Returns: undefined };
      record_promotion_activity: {
        Args: { p_opened?: string[]; p_seen?: string[] };
        Returns: undefined;
      };
      record_refund: {
        Args: { p_amount_cents: number; p_order_id: string; p_refund_id: string };
        Returns: undefined;
      };
      record_stripe_event: { Args: { p_id: string; p_type: string }; Returns: boolean };
      record_transfer: { Args: { p_order_id: string; p_transfer_id: string }; Returns: undefined };
      register_push_token: {
        Args: { p_platform: Database['public']['Enums']['push_platform']; p_token: string };
        Returns: undefined;
      };
      report_content: {
        Args: {
          p_details?: string;
          p_listing_id?: string;
          p_message_id?: string;
          p_reason: Database['public']['Enums']['report_reason'];
          p_user_id?: string;
        };
        Returns: string;
      };
      respond_to_offer: {
        Args: {
          p_accepted_time?: string;
          p_action: string;
          p_amount_cents?: number;
          p_offer_id: string;
          p_proposed_times?: string[];
        };
        Returns: string;
      };
      run_health_checks: { Args: Record<PropertyKey, never>; Returns: number };
      search_listings: {
        Args: {
          p_category_id?: string;
          p_conditions?: Database['public']['Enums']['item_condition'][];
          p_kind?: Database['public']['Enums']['listing_kind'];
          p_limit?: number;
          p_max_price_cents?: number;
          p_min_price_cents?: number;
          p_offset?: number;
          p_query?: string;
          p_sort?: string;
        };
        Returns: {
          bumped_at: string | null;
          campus_id: string;
          category_id: string;
          condition: Database['public']['Enums']['item_condition'] | null;
          cover_thumb_path: string | null;
          created_at: string;
          description: string;
          duration_minutes: number | null;
          favorites_count: number;
          id: string;
          kind: Database['public']['Enums']['listing_kind'];
          location_note: string | null;
          negotiable: boolean;
          photo_count: number;
          price_cents: number;
          price_unit: Database['public']['Enums']['price_unit'];
          published_at: string | null;
          quantity: number;
          removal_kind: string | null;
          removed_at: string | null;
          removed_reason: string | null;
          search: unknown;
          seller_id: string;
          shop_id: string | null;
          sold_at: string | null;
          status: Database['public']['Enums']['listing_status'];
          status_before_removal: Database['public']['Enums']['listing_status'] | null;
          title: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'listings';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      set_meetup_spot: { Args: { p_order_id: string; p_spot_id: string }; Returns: undefined };
      staff_alerts: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_close_report: {
        Args: {
          p_note?: string;
          p_report_id: string;
          p_status: Database['public']['Enums']['report_status'];
        };
        Returns: undefined;
      };
      staff_metrics: { Args: { p_campus_id?: string; p_days?: number }; Returns: Json };
      staff_moderate_listing: {
        Args: { p_action: string; p_listing_id: string; p_reason?: string; p_report_id?: string };
        Returns: Database['public']['Enums']['listing_status'];
      };
      staff_remove_message: {
        Args: { p_message_id: string; p_reason?: string; p_report_id?: string };
        Returns: undefined;
      };
      staff_set_account_status: {
        Args: {
          p_reason?: string;
          p_report_id?: string;
          p_status: Database['public']['Enums']['account_status'];
          p_user_id: string;
        };
        Returns: undefined;
      };
      staff_unlock_handoff: { Args: { p_note?: string; p_order_id: string }; Returns: undefined };
      staff_users: {
        Args: { p_limit?: number; p_query?: string; p_user_id?: string };
        Returns: {
          avatar_path: string;
          campus_id: string;
          campus_name: string;
          created_at: string;
          deleted_at: string;
          display_name: string;
          email: string;
          id: string;
          onboarded_at: string;
          open_reports: number;
          rating_avg: number;
          rating_count: number;
          role: Database['public']['Enums']['app_role'];
          sales_count: number;
          status: Database['public']['Enums']['account_status'];
          username: string;
        }[];
      };
      stale_cashouts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount_cents: number;
          cashout_id: string;
          stripe_account_id: string;
        }[];
      };
      start_conversation: { Args: { p_listing_id: string }; Returns: string };
      stop_promotion: { Args: { p_listing_id: string }; Returns: undefined };
      submit_review: {
        Args: { p_body?: string; p_order_id: string; p_rating: number };
        Returns: string;
      };
      unblock_user: { Args: { p_user_id: string }; Returns: undefined };
      unfinished_account_deletions: { Args: { p_limit?: number }; Returns: string[] };
      unread_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          conversations: number;
          notifications: number;
        }[];
      };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      update_cashout: {
        Args: {
          p_cashout_id?: string;
          p_failure_message?: string;
          p_paid: boolean;
          p_payout_id: string;
        };
        Returns: undefined;
      };
      update_seller_account: {
        Args: {
          p_account_id: string;
          p_details_submitted: boolean;
          p_payouts_enabled: boolean;
          p_requirements_due: string[];
          p_transfers_enabled: boolean;
        };
        Returns: string;
      };
      valid_domains: { Args: { p_domains: string[] }; Returns: boolean };
    };
    Enums: {
      account_status: 'active' | 'suspended' | 'banned';
      app_role: 'user' | 'moderator' | 'admin';
      cashout_status: 'pending' | 'paid' | 'failed';
      dispute_reason: 'not_as_described' | 'not_received' | 'damaged' | 'other';
      item_condition: 'new' | 'like_new' | 'good' | 'fair' | 'poor';
      ledger_kind: 'charge' | 'refund' | 'transfer';
      listing_kind: 'item' | 'service';
      listing_status: 'draft' | 'active' | 'reserved' | 'sold' | 'archived' | 'removed';
      message_kind: 'text' | 'image' | 'offer' | 'system';
      notification_kind:
        | 'message'
        | 'offer_received'
        | 'offer_countered'
        | 'offer_accepted'
        | 'offer_declined'
        | 'offer_withdrawn'
        | 'offer_expired'
        | 'order_paid'
        | 'order_cancelled'
        | 'order_refunded'
        | 'handoff_confirmed'
        | 'order_released'
        | 'order_disputed'
        | 'review_received'
        | 'payout_paid'
        | 'payout_failed'
        | 'listing_removed'
        | 'listing_restored'
        | 'report_resolved'
        | 'account_status'
        | 'dispute_resolved'
        | 'handoff_unlocked'
        | 'promotion_ended';
      offer_status: 'pending' | 'accepted' | 'declined' | 'countered' | 'withdrawn' | 'expired';
      order_status:
        | 'awaiting_payment'
        | 'paid'
        | 'handed_off'
        | 'released'
        | 'disputed'
        | 'cancelled'
        | 'refunded';
      price_unit: 'each' | 'session' | 'hour';
      promotion_status: 'active' | 'ended' | 'stopped';
      push_platform: 'ios' | 'android';
      report_reason: 'scam' | 'prohibited' | 'harassment' | 'spam' | 'misleading' | 'other';
      report_status: 'open' | 'resolved' | 'dismissed';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ['active', 'suspended', 'banned'],
      app_role: ['user', 'moderator', 'admin'],
      cashout_status: ['pending', 'paid', 'failed'],
      dispute_reason: ['not_as_described', 'not_received', 'damaged', 'other'],
      item_condition: ['new', 'like_new', 'good', 'fair', 'poor'],
      ledger_kind: ['charge', 'refund', 'transfer'],
      listing_kind: ['item', 'service'],
      listing_status: ['draft', 'active', 'reserved', 'sold', 'archived', 'removed'],
      message_kind: ['text', 'image', 'offer', 'system'],
      notification_kind: [
        'message',
        'offer_received',
        'offer_countered',
        'offer_accepted',
        'offer_declined',
        'offer_withdrawn',
        'offer_expired',
        'order_paid',
        'order_cancelled',
        'order_refunded',
        'handoff_confirmed',
        'order_released',
        'order_disputed',
        'review_received',
        'payout_paid',
        'payout_failed',
        'listing_removed',
        'listing_restored',
        'report_resolved',
        'account_status',
        'dispute_resolved',
        'handoff_unlocked',
        'promotion_ended',
      ],
      offer_status: ['pending', 'accepted', 'declined', 'countered', 'withdrawn', 'expired'],
      order_status: [
        'awaiting_payment',
        'paid',
        'handed_off',
        'released',
        'disputed',
        'cancelled',
        'refunded',
      ],
      price_unit: ['each', 'session', 'hour'],
      promotion_status: ['active', 'ended', 'stopped'],
      push_platform: ['ios', 'android'],
      report_reason: ['scam', 'prohibited', 'harassment', 'spam', 'misleading', 'other'],
      report_status: ['open', 'resolved', 'dismissed'],
    },
  },
} as const;
