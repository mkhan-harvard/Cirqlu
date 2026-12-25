export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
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
      campus_id_for_email: { Args: { p_email: string }; Returns: string };
      check_email_domain: { Args: { p_email: string }; Returns: Json };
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
      hook_before_user_created: { Args: { event: Json }; Returns: Json };
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      join_waitlist: { Args: { p_email: string; p_school_name?: string }; Returns: undefined };
      valid_domains: { Args: { p_domains: string[] }; Returns: boolean };
    };
    Enums: {
      account_status: 'active' | 'suspended' | 'banned';
      app_role: 'user' | 'moderator' | 'admin';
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
    },
  },
} as const;
