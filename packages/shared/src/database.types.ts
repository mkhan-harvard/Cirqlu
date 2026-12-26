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
          search: unknown;
          seller_id: string;
          shop_id: string | null;
          sold_at: string | null;
          status: Database['public']['Enums']['listing_status'];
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
          search?: unknown;
          seller_id?: string;
          shop_id?: string | null;
          sold_at?: string | null;
          status?: Database['public']['Enums']['listing_status'];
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
          search?: unknown;
          seller_id?: string;
          shop_id?: string | null;
          sold_at?: string | null;
          status?: Database['public']['Enums']['listing_status'];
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
      profiles: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          campus_id: string | null;
          created_at: string;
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
          role: Database['public']['Enums']['app_role'];
        };
        ComputedFields: never;
        Insert: {
          campus_id?: string | null;
          created_at?: string;
          email: string;
          note?: string | null;
          role?: Database['public']['Enums']['app_role'];
        };
        Update: {
          campus_id?: string | null;
          created_at?: string;
          email?: string;
          note?: string | null;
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
      auth_app_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Enums']['app_role'];
      };
      auth_campus_id: { Args: Record<PropertyKey, never>; Returns: string };
      block_user: { Args: { p_user_id: string }; Returns: undefined };
      campus_id_for_email: { Args: { p_email: string }; Returns: string };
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
      custom_access_token_hook: { Args: { event: Json }; Returns: Json };
      email_domain: { Args: { p_email: string }; Returns: string };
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
      mark_read: { Args: { p_conversation_id: string }; Returns: undefined };
      mentions_off_app_contact: { Args: { p_text: string }; Returns: boolean };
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
          search: unknown;
          seller_id: string;
          shop_id: string | null;
          sold_at: string | null;
          status: Database['public']['Enums']['listing_status'];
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
      start_conversation: { Args: { p_listing_id: string }; Returns: string };
      unblock_user: { Args: { p_user_id: string }; Returns: undefined };
      unread_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          conversations: number;
          notifications: number;
        }[];
      };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      valid_domains: { Args: { p_domains: string[] }; Returns: boolean };
    };
    Enums: {
      account_status: 'active' | 'suspended' | 'banned';
      app_role: 'user' | 'moderator' | 'admin';
      item_condition: 'new' | 'like_new' | 'good' | 'fair' | 'poor';
      listing_kind: 'item' | 'service';
      listing_status: 'draft' | 'active' | 'reserved' | 'sold' | 'archived';
      message_kind: 'text' | 'image' | 'offer' | 'system';
      notification_kind:
        | 'message'
        | 'offer_received'
        | 'offer_countered'
        | 'offer_accepted'
        | 'offer_declined'
        | 'offer_withdrawn'
        | 'offer_expired';
      offer_status: 'pending' | 'accepted' | 'declined' | 'countered' | 'withdrawn' | 'expired';
      price_unit: 'each' | 'session' | 'hour';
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
      item_condition: ['new', 'like_new', 'good', 'fair', 'poor'],
      listing_kind: ['item', 'service'],
      listing_status: ['draft', 'active', 'reserved', 'sold', 'archived'],
      message_kind: ['text', 'image', 'offer', 'system'],
      notification_kind: [
        'message',
        'offer_received',
        'offer_countered',
        'offer_accepted',
        'offer_declined',
        'offer_withdrawn',
        'offer_expired',
      ],
      offer_status: ['pending', 'accepted', 'declined', 'countered', 'withdrawn', 'expired'],
      price_unit: ['each', 'session', 'hour'],
      push_platform: ['ios', 'android'],
      report_reason: ['scam', 'prohibited', 'harassment', 'spam', 'misleading', 'other'],
      report_status: ['open', 'resolved', 'dismissed'],
    },
  },
} as const;
