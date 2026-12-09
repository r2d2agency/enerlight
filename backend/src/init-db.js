import { pool } from './db.js';

// ============================================
// STEP 1: ENUMS (must be first)
// ============================================
const step1Enums = `
DO $$
BEGIN
  -- Create enum if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE app_role AS ENUM ('owner', 'admin', 'manager', 'agent', 'user');
  ELSE
    -- Ensure all expected values exist (supports older schemas)
    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'owner';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'admin';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'manager';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'agent';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'user';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'supervisor';
    EXCEPTION WHEN duplicate_object THEN NULL; END;

    BEGIN
      ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'designer';
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
`;

// ============================================
// STEP 2: CORE TABLES (no foreign key dependencies)
// ============================================
const step2CoreTables = {
  name: 'Core Tables (users, plans)',
  sql: `

-- Users table

-- Permission Templates
CREATE TABLE IF NOT EXISTS permission_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(50) DEFAULT 'Users',
    permissions JSONB NOT NULL,
    organization_id UUID,
    status TEXT DEFAULT 'active',
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    is_superadmin BOOLEAN DEFAULT false,
    password_changed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add is_superadmin column if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_superadmin BOOLEAN DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP WITH TIME ZONE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS temp_password_expires_at TIMESTAMP WITH TIME ZONE;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Plans table (SaaS)
CREATE TABLE IF NOT EXISTS plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    max_connections INTEGER NOT NULL DEFAULT 1,
    max_monthly_messages INTEGER NOT NULL DEFAULT 1000,
    max_users INTEGER NOT NULL DEFAULT 5,
    max_supervisors INTEGER NOT NULL DEFAULT 1,
    has_asaas_integration BOOLEAN DEFAULT false,
    has_chat BOOLEAN DEFAULT true,
    has_whatsapp_groups BOOLEAN DEFAULT false,
    has_campaigns BOOLEAN DEFAULT true,
    has_chatbots BOOLEAN DEFAULT true,
    has_scheduled_messages BOOLEAN DEFAULT true,
    price DECIMAL(10, 2) NOT NULL DEFAULT 0,
    billing_period VARCHAR(20) DEFAULT 'monthly',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add new plan columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_users INTEGER NOT NULL DEFAULT 5;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_supervisors INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_whatsapp_groups BOOLEAN DEFAULT false;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_campaigns BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_chatbots BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_scheduled_messages BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS visible_on_signup BOOLEAN DEFAULT false;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS trial_days INTEGER DEFAULT 3;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_departments BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_lead_scoring BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_ai_summary BOOLEAN DEFAULT true;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_group_secretary BOOLEAN DEFAULT false;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_ghost BOOLEAN DEFAULT false;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_projects BOOLEAN DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp_phone TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS cpf TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS work_start_time TIME;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS work_end_time TIME;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS lunch_start_time TIME;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS lunch_end_time TIME;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS authorized_radius_meters INTEGER DEFAULT 100;
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS authorized_latitude DECIMAL(10, 8);
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS authorized_longitude DECIMAL(11, 8);
    ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active';
    
    -- RH Authorized Locations table
    -- Moved to separate DO block
    NULL;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

`,
  critical: true
};

const step2bFixes = {
  name: 'Core Table Fixes',
  sql: `
DO $$
BEGIN
    CREATE TABLE IF NOT EXISTS rh_authorized_locations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
        name VARCHAR(255) NOT NULL,
        latitude DECIMAL(10, 8) NOT NULL,
        longitude DECIMAL(11, 8) NOT NULL,
        radius_meters INTEGER DEFAULT 100,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
EXCEPTION WHEN OTHERS THEN NULL; 
END $$;

DO $$ 
BEGIN
    CREATE TABLE IF NOT EXISTS price_list_categories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
        category VARCHAR(255) NOT NULL,
        subcategory VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(organization_id, category, subcategory)
    );
EXCEPTION WHEN OTHERS THEN NULL; 
END $$;

-- Fix permission_templates
DO $$
BEGIN
    ALTER TABLE permission_templates ADD COLUMN IF NOT EXISTS organization_id UUID;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE permission_templates ADD CONSTRAINT fk_permission_templates_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE permission_templates ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    UPDATE permission_templates SET status = 'active' WHERE status IS NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE permission_templates ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    -- Fix for role "authenticated" does not exist in some environments
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role;
    END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_tables WHERE tablename = 'permission_templates') THEN
        CREATE TABLE permission_templates (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(255) NOT NULL,
            description TEXT,
            icon VARCHAR(50) DEFAULT 'Users',
            permissions JSONB NOT NULL DEFAULT '{}',
            organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
            status TEXT DEFAULT 'active',
            is_default BOOLEAN DEFAULT false,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    ELSE
        -- Ensure all columns exist
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'permission_templates' AND column_name = 'organization_id') THEN
            ALTER TABLE permission_templates ADD COLUMN organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'permission_templates' AND column_name = 'status') THEN
            ALTER TABLE permission_templates ADD COLUMN status TEXT DEFAULT 'active';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'permission_templates' AND column_name = 'is_default') THEN
            ALTER TABLE permission_templates ADD COLUMN is_default BOOLEAN DEFAULT false;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'permission_templates' AND column_name = 'sort_order') THEN
            ALTER TABLE permission_templates ADD COLUMN sort_order INTEGER DEFAULT 0;
        END IF;
        
        -- Fix nullable permissions
        ALTER TABLE permission_templates ALTER COLUMN permissions SET DEFAULT '{}';
        UPDATE permission_templates SET permissions = '{}' WHERE permissions IS NULL;
        ALTER TABLE permission_templates ALTER COLUMN permissions SET NOT NULL;
    END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
`,
  critical: true
};


// ============================================
// STEP 3: ORGANIZATIONS (depends on plans)
// ============================================
const step3Organizations = `
-- Organizations (multi-tenant)
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    logo_url TEXT,
    plan_id UUID REFERENCES plans(id) ON DELETE SET NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    asaas_customer_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add plan columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES plans(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS asaas_customer_id VARCHAR(100);
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS modules_enabled JSONB DEFAULT '{"campaigns": true, "billing": true, "groups": true, "scheduled_messages": true, "chatbots": true, "chat": true}'::jsonb;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Organização: configuração global de IA (OpenAI/Gemini)
DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ai_provider VARCHAR(20) DEFAULT 'none';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ai_model VARCHAR(100);
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ai_api_key TEXT;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Organização: horário de trabalho para agendamento inteligente
DO $$ BEGIN
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS work_schedule JSONB DEFAULT '{
      "timezone": "America/Sao_Paulo",
      "work_days": [1,2,3,4,5],
      "work_start": "08:00",
      "work_end": "18:00",
      "lunch_start": "12:00",
      "lunch_end": "13:00",
      "slot_duration_minutes": 60,
      "buffer_minutes": 15
    }'::jsonb;
EXCEPTION WHEN duplicate_column THEN null; END $$;
`;

// ============================================
// STEP 4: USER RELATIONS (depends on users, organizations)
// ============================================
const step4UserRelations = `
-- Organization Members
CREATE TABLE IF NOT EXISTS organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    role app_role NOT NULL DEFAULT 'agent',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (organization_id, user_id)
);

-- User roles (legacy/global roles)
CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    role app_role NOT NULL DEFAULT 'user',
    UNIQUE (user_id, role)
);
`;

// ============================================
// STEP 5: CONNECTIONS (depends on users, organizations)
// ============================================
const step5Connections = `
-- WhatsApp Connections (Evolution API + W-API)
CREATE TABLE IF NOT EXISTS connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,

    -- Evolution provider fields (nullable because W-API doesn't use them)
    api_url VARCHAR(500),
    api_key VARCHAR(500),
    instance_name VARCHAR(255),

    -- Multi-provider fields
    provider VARCHAR(20) NOT NULL DEFAULT 'evolution',
    instance_id VARCHAR(255),
    wapi_token TEXT,

    status VARCHAR(50) DEFAULT 'disconnected',
    phone_number VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add organization_id column if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Add webhook_url column if not exists
DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS webhook_url TEXT;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- W-API / multi-provider columns (for existing databases)
DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS provider VARCHAR(20) DEFAULT 'evolution';
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS instance_id VARCHAR(255);
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS wapi_token TEXT;
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS show_groups BOOLEAN DEFAULT false;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Meta WhatsApp Business API columns
DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS meta_waba_id VARCHAR(255);
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS meta_phone_number_id VARCHAR(255);
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS meta_access_token TEXT;
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS meta_app_secret VARCHAR(500);
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Ensure nullable Evolution-only columns (required by Evolution, but unused by W-API)
DO $$ BEGIN
    ALTER TABLE connections ALTER COLUMN api_url DROP NOT NULL;
EXCEPTION WHEN others THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE connections ALTER COLUMN api_key DROP NOT NULL;
EXCEPTION WHEN others THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE connections ALTER COLUMN instance_name DROP NOT NULL;
EXCEPTION WHEN others THEN null; END $$;

-- Enforce required fields per provider
DO $$
BEGIN
    -- Normalize provider with smart detection (W-API rows have instance_id + wapi_token)
    UPDATE connections 
       SET provider = 'wapi' 
     WHERE provider IS NULL 
       AND instance_id IS NOT NULL 
       AND wapi_token IS NOT NULL;

    -- Fix mis-tagged rows: if marked as 'evolution' but only has W-API fields, retag to 'wapi'
    UPDATE connections
       SET provider = 'wapi'
     WHERE provider = 'evolution'
       AND instance_id IS NOT NULL
       AND wapi_token IS NOT NULL
       AND (api_url IS NULL OR api_key IS NULL OR instance_name IS NULL);

    -- Remaining NULLs default to evolution
    UPDATE connections SET provider = 'evolution' WHERE provider IS NULL;

    -- Provider value constraint
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'connections_provider_chk') THEN
        ALTER TABLE connections
        ADD CONSTRAINT connections_provider_chk
        CHECK (provider IN ('evolution', 'wapi', 'uazapi'));
    ELSE
        -- Recria o constraint se ainda não incluir 'uazapi'
        IF EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = 'connections_provider_chk'
               AND pg_get_constraintdef(oid) NOT LIKE '%uazapi%'
        ) THEN
            ALTER TABLE connections DROP CONSTRAINT connections_provider_chk;
            ALTER TABLE connections
            ADD CONSTRAINT connections_provider_chk
            CHECK (provider IN ('evolution', 'wapi', 'uazapi'));
        END IF;
    END IF;

    -- Required fields per provider constraint
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'connections_provider_required_fields_chk') THEN
        ALTER TABLE connections
        ADD CONSTRAINT connections_provider_required_fields_chk
        CHECK (
            (provider = 'wapi' AND instance_id IS NOT NULL AND wapi_token IS NOT NULL)
            OR
            (provider = 'evolution' AND api_url IS NOT NULL AND api_key IS NOT NULL AND instance_name IS NOT NULL)
            OR
            (provider = 'uazapi' AND api_url IS NOT NULL AND api_key IS NOT NULL)
        );
    ELSE
        IF EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = 'connections_provider_required_fields_chk'
               AND pg_get_constraintdef(oid) NOT LIKE '%uazapi%'
        ) THEN
            ALTER TABLE connections DROP CONSTRAINT connections_provider_required_fields_chk;
            ALTER TABLE connections
            ADD CONSTRAINT connections_provider_required_fields_chk
            CHECK (
                (provider = 'wapi' AND instance_id IS NOT NULL AND wapi_token IS NOT NULL)
                OR
                (provider = 'evolution' AND api_url IS NOT NULL AND api_key IS NOT NULL AND instance_name IS NOT NULL)
                OR
                (provider = 'uazapi' AND api_url IS NOT NULL AND api_key IS NOT NULL)
            );
        END IF;
    END IF;
END $$;

-- segment column
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS segment TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- estimated_start and estimated_end columns
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS estimated_start DATE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS estimated_end DATE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;


-- Connection Members
CREATE TABLE IF NOT EXISTS connection_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    can_view BOOLEAN DEFAULT true,
    can_send BOOLEAN DEFAULT true,
    can_manage BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (connection_id, user_id)
);
`;

// ============================================
// STEP 6: CONTACTS & MESSAGES (depends on users, connections)
// ============================================
const step6ContactsMessages = `
-- Contact Lists
CREATE TABLE IF NOT EXISTS contact_lists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add connection_id column if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE contact_lists ADD COLUMN IF NOT EXISTS connection_id UUID REFERENCES connections(id) ON DELETE CASCADE;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Contacts
CREATE TABLE IF NOT EXISTS contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    list_id UUID REFERENCES contact_lists(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    jid VARCHAR(100),
    profile_picture_url TEXT,
    push_name VARCHAR(255),
    verified BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add missing columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS is_whatsapp BOOLEAN;
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS jid VARCHAR(100);
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS profile_picture_url TEXT;
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS push_name VARCHAR(255);
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS verified BOOLEAN DEFAULT false;
    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email VARCHAR(255);
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Message Templates
CREATE TABLE IF NOT EXISTS message_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    items JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
`;

// ============================================
// STEP 7: CAMPAIGNS (depends on contacts, messages, connections)
// ============================================
const step7Campaigns = `
-- Campaigns
CREATE TABLE IF NOT EXISTS campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
    list_id UUID REFERENCES contact_lists(id) ON DELETE SET NULL,
    message_id UUID REFERENCES message_templates(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'pending',
    scheduled_at TIMESTAMP WITH TIME ZONE,
    start_date TIMESTAMP WITH TIME ZONE,
    end_date TIMESTAMP WITH TIME ZONE,
    start_time VARCHAR(10),
    end_time VARCHAR(10),
    min_delay INTEGER DEFAULT 120,
    max_delay INTEGER DEFAULT 300,
    pause_after_messages INTEGER DEFAULT 20,
    pause_duration INTEGER DEFAULT 10,
    random_order BOOLEAN DEFAULT false,
    sent_count INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add new campaign columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS start_date TIMESTAMP WITH TIME ZONE;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS end_date TIMESTAMP WITH TIME ZONE;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS start_time VARCHAR(10);
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS end_time VARCHAR(10);
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS pause_after_messages INTEGER DEFAULT 20;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS pause_duration INTEGER DEFAULT 10;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS random_order BOOLEAN DEFAULT false;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS flow_id UUID;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Add foreign key for flow_id if flows table exists
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'flows') THEN
        BEGIN
            ALTER TABLE campaigns 
            ADD CONSTRAINT campaigns_flow_id_fkey 
            FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE SET NULL;
        EXCEPTION 
            WHEN duplicate_object THEN null;
        END;
    END IF;
END $$;

-- Create index for flow-based campaigns
CREATE INDEX IF NOT EXISTS idx_campaigns_flow_id ON campaigns(flow_id);

-- Campaign Messages Log
CREATE TABLE IF NOT EXISTS campaign_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    message_id UUID REFERENCES message_templates(id) ON DELETE SET NULL,
    phone VARCHAR(50) NOT NULL,
    status VARCHAR(50) DEFAULT 'pending',
    scheduled_at TIMESTAMP WITH TIME ZONE,
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add new campaign_messages columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE campaign_messages ADD COLUMN IF NOT EXISTS message_id UUID REFERENCES message_templates(id) ON DELETE SET NULL;
    ALTER TABLE campaign_messages ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP WITH TIME ZONE;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;
`;

// ============================================
// STEP 8: ASAAS INTEGRATION (depends on organizations, connections)
// ============================================
const step8Asaas = `
-- Asaas Integrations
CREATE TABLE IF NOT EXISTS asaas_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL UNIQUE,
    api_key VARCHAR(500) NOT NULL,
    environment VARCHAR(20) DEFAULT 'sandbox',
    webhook_token VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    last_sync_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Billing Notification Rules
CREATE TABLE IF NOT EXISTS billing_notification_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    trigger_type VARCHAR(50) NOT NULL,
    days_offset INTEGER NOT NULL DEFAULT 0,
    max_days_overdue INTEGER,
    message_template TEXT NOT NULL,
    send_time TIME DEFAULT '09:00',
    min_delay INTEGER DEFAULT 120,
    max_delay INTEGER DEFAULT 300,
    pause_after_messages INTEGER DEFAULT 20,
    pause_duration INTEGER DEFAULT 600,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add delay columns if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE billing_notification_rules ADD COLUMN IF NOT EXISTS min_delay INTEGER DEFAULT 120;
    ALTER TABLE billing_notification_rules ADD COLUMN IF NOT EXISTS max_delay INTEGER DEFAULT 300;
    ALTER TABLE billing_notification_rules ADD COLUMN IF NOT EXISTS pause_after_messages INTEGER DEFAULT 20;
    ALTER TABLE billing_notification_rules ADD COLUMN IF NOT EXISTS pause_duration INTEGER DEFAULT 600;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Asaas Customers (cached)
CREATE TABLE IF NOT EXISTS asaas_customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    asaas_id VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    cpf_cnpj VARCHAR(20),
    external_reference VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (organization_id, asaas_id)
);

-- Asaas Payments (cached)
CREATE TABLE IF NOT EXISTS asaas_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    asaas_id VARCHAR(100) NOT NULL,
    customer_id UUID REFERENCES asaas_customers(id) ON DELETE CASCADE,
    asaas_customer_id VARCHAR(100) NOT NULL,
    value DECIMAL(10, 2) NOT NULL,
    net_value DECIMAL(10, 2),
    due_date DATE NOT NULL,
    billing_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL,
    payment_link TEXT,
    invoice_url TEXT,
    bank_slip_url TEXT,
    pix_qr_code TEXT,
    pix_copy_paste TEXT,
    description TEXT,
    external_reference VARCHAR(255),
    confirmed_date DATE,
    payment_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (organization_id, asaas_id)
);

-- Billing Notifications Log
CREATE TABLE IF NOT EXISTS billing_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    payment_id UUID REFERENCES asaas_payments(id) ON DELETE CASCADE NOT NULL,
    rule_id UUID REFERENCES billing_notification_rules(id) ON DELETE SET NULL,
    phone VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'pending',
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Asaas Webhook Events Log
CREATE TABLE IF NOT EXISTS asaas_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    event_type VARCHAR(100) NOT NULL,
    payment_id VARCHAR(100),
    payload JSONB NOT NULL,
    processed BOOLEAN DEFAULT false,
    processed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- ASAAS v3 (advanced billing controls)
-- These columns/tables are required by backend/src/routes/asaas.js
-- ============================================

-- Customer blacklist + pause controls
DO $$ BEGIN
    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS is_blacklisted BOOLEAN DEFAULT false;
    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS blacklist_reason TEXT;
    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS blacklisted_at TIMESTAMP WITH TIME ZONE;

    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS billing_paused BOOLEAN DEFAULT false;
    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS billing_paused_until TIMESTAMP WITH TIME ZONE;
    ALTER TABLE asaas_customers ADD COLUMN IF NOT EXISTS billing_paused_reason TEXT;
EXCEPTION
    WHEN duplicate_column THEN null;
    WHEN others THEN null;
END $$;

-- Integration settings (limits/alerts/global pause)
DO $$ BEGIN
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS daily_message_limit_per_customer INTEGER;

    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS billing_paused BOOLEAN DEFAULT false;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS billing_paused_until TIMESTAMP WITH TIME ZONE;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS billing_paused_reason TEXT;

    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS critical_alert_threshold DECIMAL(10, 2);
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS critical_alert_days INTEGER;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS alert_email TEXT;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS alert_whatsapp BOOLEAN DEFAULT false;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS alert_connection_id UUID REFERENCES connections(id) ON DELETE SET NULL;

    -- Auto-sync settings (for 2AM/8AM CRON jobs)
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS auto_sync_enabled BOOLEAN DEFAULT true;
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS sync_time_morning VARCHAR(5) DEFAULT '02:00';
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS check_time_morning VARCHAR(5) DEFAULT '08:00';
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS last_check_at TIMESTAMP WITH TIME ZONE;
    
    -- Webhook configuration
    ALTER TABLE asaas_integrations ADD COLUMN IF NOT EXISTS webhook_url TEXT;
EXCEPTION
    WHEN duplicate_column THEN null;
    WHEN others THEN null;
END $$;

-- Daily message count per customer (anti-spam)
CREATE TABLE IF NOT EXISTS billing_daily_message_count (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    customer_id UUID REFERENCES asaas_customers(id) ON DELETE CASCADE NOT NULL,
    day DATE NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (customer_id, day)
);

-- Critical delinquency alerts
CREATE TABLE IF NOT EXISTS billing_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    customer_id UUID REFERENCES asaas_customers(id) ON DELETE CASCADE,
    alert_type VARCHAR(50) NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    total_overdue DECIMAL(12, 2),
    days_overdue INTEGER,
    is_read BOOLEAN DEFAULT false,
    is_resolved BOOLEAN DEFAULT false,
    resolved_at TIMESTAMP WITH TIME ZONE,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
`;

// ============================================
// STEP 9: CHAT SYSTEM (depends on connections, users, organizations)
// ============================================
const step9Chat = `
-- Conversations
CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    remote_jid VARCHAR(100) NOT NULL,
    contact_name VARCHAR(255),
    contact_phone VARCHAR(50),
    last_message_at TIMESTAMP WITH TIME ZONE,
    unread_count INTEGER DEFAULT 0,
    is_archived BOOLEAN DEFAULT false,
    is_pinned BOOLEAN DEFAULT false,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (connection_id, remote_jid)
);

-- Add is_pinned column if not exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_group BOOLEAN DEFAULT false;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS group_name VARCHAR(255);
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Conversation Tags
CREATE TABLE IF NOT EXISTS conversation_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(20) DEFAULT '#6366f1',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (organization_id, name)
);

-- Conversation Tag Links
CREATE TABLE IF NOT EXISTS conversation_tag_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
    tag_id UUID REFERENCES conversation_tags(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (conversation_id, tag_id)
);

-- Chat Messages
CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
    message_id VARCHAR(100),
    from_me BOOLEAN DEFAULT false,
    sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content TEXT,
    message_type VARCHAR(50) DEFAULT 'text',
    media_url TEXT,
    media_mimetype VARCHAR(100),
    wa_media_key TEXT,
    quoted_message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'sent',
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Ensure W-API media key column exists (for existing databases)
DO $$ BEGIN
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS wa_media_key TEXT;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Add sender_name column for group messages (WhatsApp pushName)
DO $$ BEGIN
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS sender_name VARCHAR(255);
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS sender_phone VARCHAR(50);
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS error_message TEXT;
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_edited BOOLEAN DEFAULT false;
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Add unique index on message_id to prevent duplicates (excludes temp_ messages)
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_message_id 
  ON chat_messages (message_id) 
  WHERE message_id IS NOT NULL AND message_id NOT LIKE 'temp_%';

-- Backward compatibility: if older DB has quoted_message_id as VARCHAR, convert to UUID
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'chat_messages'
      AND column_name = 'quoted_message_id'
      AND data_type = 'character varying'
  ) THEN
    ALTER TABLE chat_messages
      ALTER COLUMN quoted_message_id TYPE UUID
      USING NULLIF(quoted_message_id, '')::uuid;
  END IF;
EXCEPTION WHEN others THEN
  -- Ignore conversion errors to avoid blocking startup
  NULL;
END $$;

-- Internal Notes (Chat)
CREATE TABLE IF NOT EXISTS conversation_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Scheduled Messages (Chat)
CREATE TABLE IF NOT EXISTS scheduled_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content TEXT,
    message_type VARCHAR(20) DEFAULT 'text',
    media_url TEXT,
    media_mimetype VARCHAR(100),
    scheduled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    timezone VARCHAR(50) DEFAULT 'America/Sao_Paulo',
    status VARCHAR(20) DEFAULT 'pending',
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Quick Replies (Chat productivity)
CREATE TABLE IF NOT EXISTS quick_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    shortcut VARCHAR(50),
    category VARCHAR(100),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Backward-compatible column adds (older databases may miss columns)
DO $$ BEGIN
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS shortcut VARCHAR(50);
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS category VARCHAR(100);
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS created_by UUID;
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS is_global BOOLEAN DEFAULT false;
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
    ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
EXCEPTION
    WHEN duplicate_column THEN null;
    WHEN others THEN null;
END $$;

-- Alerts (for scheduled message sent notifications)
CREATE TABLE IF NOT EXISTS user_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'scheduled_message_sent',
    title VARCHAR(255) NOT NULL,
    message TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Chat Contacts (agenda de contatos para chat - não campanhas)
CREATE TABLE IF NOT EXISTS chat_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    jid VARCHAR(100),
    profile_picture_url TEXT,
    push_name VARCHAR(255),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_deleted BOOLEAN DEFAULT false,
    deleted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (connection_id, phone)
);

-- Backward-compatible column adds for chat_contacts
DO $$ BEGIN
    ALTER TABLE chat_contacts ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false;
    ALTER TABLE chat_contacts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
EXCEPTION
    WHEN duplicate_column THEN null;
    WHEN others THEN null;
END $$;
`;

// ============================================
// STEP 10: SYSTEM SETTINGS
// ============================================
const step10Settings = `
-- System Settings (for branding, logos, etc)
CREATE TABLE IF NOT EXISTS system_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key VARCHAR(100) UNIQUE NOT NULL,
    value TEXT,
    description TEXT,
    updated_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert default settings if not exists
INSERT INTO system_settings (key, value, description) VALUES
    ('logo_login', NULL, 'Logo da tela de login'),
    ('logo_sidebar', NULL, 'Logo/ícone da sidebar'),
    ('favicon', NULL, 'Favicon do sistema')
ON CONFLICT (key) DO NOTHING;
`;

// ============================================
// STEP 11: INDEXES (last step, non-critical)
// ============================================
const step11Indexes = `
CREATE INDEX IF NOT EXISTS idx_connections_user_id ON connections(user_id);
CREATE INDEX IF NOT EXISTS idx_connections_org ON connections(organization_id);
CREATE INDEX IF NOT EXISTS idx_contact_lists_user_id ON contact_lists(user_id);
CREATE INDEX IF NOT EXISTS idx_contact_lists_conn ON contact_lists(connection_id);
CREATE INDEX IF NOT EXISTS idx_contacts_list_id ON contacts(list_id);
CREATE INDEX IF NOT EXISTS idx_contacts_jid ON contacts(jid);
CREATE INDEX IF NOT EXISTS idx_message_templates_user_id ON message_templates(user_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_user_id ON campaigns(user_id);
CREATE INDEX IF NOT EXISTS idx_campaign_messages_campaign_id ON campaign_messages(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_messages_status ON campaign_messages(status);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_connection_members_conn ON connection_members(connection_id);
CREATE INDEX IF NOT EXISTS idx_connection_members_user ON connection_members(user_id);
CREATE INDEX IF NOT EXISTS idx_asaas_integrations_org ON asaas_integrations(organization_id);
CREATE INDEX IF NOT EXISTS idx_asaas_customers_org ON asaas_customers(organization_id);
CREATE INDEX IF NOT EXISTS idx_asaas_payments_org ON asaas_payments(organization_id);
CREATE INDEX IF NOT EXISTS idx_asaas_payments_status ON asaas_payments(status);
CREATE INDEX IF NOT EXISTS idx_asaas_payments_due_date ON asaas_payments(due_date);
CREATE INDEX IF NOT EXISTS idx_billing_notifications_payment ON billing_notifications(payment_id);

CREATE INDEX IF NOT EXISTS idx_billing_alerts_org ON billing_alerts(organization_id);
CREATE INDEX IF NOT EXISTS idx_billing_alerts_unresolved ON billing_alerts(organization_id, is_resolved) WHERE is_resolved = false;
CREATE INDEX IF NOT EXISTS idx_billing_daily_msg_customer_day ON billing_daily_message_count(customer_id, day);

CREATE INDEX IF NOT EXISTS idx_conversations_conn ON conversations(connection_id);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned ON conversations(assigned_to);
CREATE INDEX IF NOT EXISTS idx_chat_messages_conv ON chat_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_timestamp ON chat_messages(timestamp);

CREATE INDEX IF NOT EXISTS idx_conversation_notes_conv ON conversation_notes(conversation_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_messages_status_time ON scheduled_messages(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_quick_replies_org ON quick_replies(organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_quick_replies_shortcut_org ON quick_replies(organization_id, shortcut) WHERE shortcut IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_user_alerts_user_unread ON user_alerts(user_id, is_read) WHERE is_read = false;
CREATE INDEX IF NOT EXISTS idx_chat_contacts_conn ON chat_contacts(connection_id);
CREATE INDEX IF NOT EXISTS idx_chat_contacts_phone ON chat_contacts(phone);
`;

// Step 12: Attendance Status
const step12Attendance = `
-- Attendance status columns for conversations
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS attendance_status VARCHAR(20) DEFAULT 'waiting';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS accepted_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_conversations_attendance_status ON conversations(attendance_status);
CREATE INDEX IF NOT EXISTS idx_conversations_accepted_by ON conversations(accepted_by);
`;

// Step 13: Chatbots System
const step13Chatbots = `
-- Enum para provedor de IA
DO $$ BEGIN
  CREATE TYPE ai_provider AS ENUM ('gemini', 'openai', 'none');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Enum para modo de operação do chatbot
DO $$ BEGIN
  CREATE TYPE chatbot_mode AS ENUM ('always', 'business_hours', 'outside_hours', 'pre_service');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Enum para tipo de nó do fluxo
DO $$ BEGIN
  CREATE TYPE flow_node_type AS ENUM ('start', 'message', 'menu', 'input', 'condition', 'action', 'transfer', 'ai_response', 'end');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Tabela principal de chatbots
CREATE TABLE IF NOT EXISTS chatbots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
  
  name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT false,
  
  mode chatbot_mode DEFAULT 'always',
  business_hours_start TIME DEFAULT '08:00',
  business_hours_end TIME DEFAULT '18:00',
  business_days INTEGER[] DEFAULT ARRAY[1,2,3,4,5],
  timezone VARCHAR(50) DEFAULT 'America/Sao_Paulo',
  
  ai_provider ai_provider DEFAULT 'none',
  ai_model VARCHAR(100),
  ai_api_key TEXT,
  ai_system_prompt TEXT,
  ai_temperature DECIMAL(2,1) DEFAULT 0.7,
  ai_max_tokens INTEGER DEFAULT 500,
  
  welcome_message TEXT,
  fallback_message TEXT DEFAULT 'Desculpe, não entendi. Vou transferir você para um atendente.',
  transfer_after_failures INTEGER DEFAULT 3,
  typing_delay_ms INTEGER DEFAULT 1500,
  
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chatbots_organization ON chatbots(organization_id);
CREATE INDEX IF NOT EXISTS idx_chatbots_connection ON chatbots(connection_id);
CREATE INDEX IF NOT EXISTS idx_chatbots_active ON chatbots(is_active);

-- Tabela de fluxos do chatbot
CREATE TABLE IF NOT EXISTS chatbot_flows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  
  node_id VARCHAR(50) NOT NULL,
  node_type flow_node_type NOT NULL,
  name VARCHAR(255),
  
  position_x INTEGER DEFAULT 0,
  position_y INTEGER DEFAULT 0,
  
  content JSONB DEFAULT '{}',
  next_node_id VARCHAR(50),
  order_index INTEGER DEFAULT 0,
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id, node_id)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_flows_chatbot ON chatbot_flows(chatbot_id);

-- Tabela de sessões do chatbot
CREATE TABLE IF NOT EXISTS chatbot_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  contact_phone VARCHAR(50) NOT NULL,
  
  current_node_id VARCHAR(50),
  variables JSONB DEFAULT '{}',
  
  is_active BOOLEAN DEFAULT true,
  failure_count INTEGER DEFAULT 0,
  transferred_at TIMESTAMP WITH TIME ZONE,
  transferred_to UUID REFERENCES users(id),
  
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_interaction_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_chatbot_sessions_chatbot ON chatbot_sessions(chatbot_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_sessions_conversation ON chatbot_sessions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_sessions_active ON chatbot_sessions(is_active);

-- Tabela de mensagens do chatbot
CREATE TABLE IF NOT EXISTS chatbot_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chatbot_sessions(id) ON DELETE CASCADE,
  
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
  content TEXT,
  message_type VARCHAR(20) DEFAULT 'text',
  media_url TEXT,
  
  node_id VARCHAR(50),
  ai_generated BOOLEAN DEFAULT false,
  ai_tokens_used INTEGER,
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chatbot_messages_session ON chatbot_messages(session_id);

-- Tabela de estatísticas
CREATE TABLE IF NOT EXISTS chatbot_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  
  total_sessions INTEGER DEFAULT 0,
  completed_sessions INTEGER DEFAULT 0,
  transferred_sessions INTEGER DEFAULT 0,
  
  total_messages_in INTEGER DEFAULT 0,
  total_messages_out INTEGER DEFAULT 0,
  
  ai_requests INTEGER DEFAULT 0,
  ai_tokens_used INTEGER DEFAULT 0,
  
  avg_session_duration_seconds INTEGER,
  avg_messages_per_session DECIMAL(5,2),
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id, date)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_stats_chatbot_date ON chatbot_stats(chatbot_id, date);
`;

// Step 14: Chatbot Permissions
const step14ChatbotPermissions = `
-- Enum para nível de permissão de chatbot
DO $$ BEGIN
  CREATE TYPE chatbot_permission_level AS ENUM ('view', 'edit', 'manage', 'owner');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Tabela de múltiplas conexões por chatbot
CREATE TABLE IF NOT EXISTS chatbot_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id, connection_id)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_connections_chatbot ON chatbot_connections(chatbot_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_connections_connection ON chatbot_connections(connection_id);

-- Tabela de permissões de usuário para chatbots
CREATE TABLE IF NOT EXISTS chatbot_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_level chatbot_permission_level NOT NULL DEFAULT 'view',
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_permissions_chatbot ON chatbot_permissions(chatbot_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_permissions_user ON chatbot_permissions(user_id);

-- Configuração de permissões por papel (role-based)
CREATE TABLE IF NOT EXISTS chatbot_role_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  
  -- Quais papéis podem fazer o quê
  owner_can_manage BOOLEAN DEFAULT true,
  admin_can_manage BOOLEAN DEFAULT true,
  admin_can_edit BOOLEAN DEFAULT true,
  manager_can_view BOOLEAN DEFAULT true,
  manager_can_edit BOOLEAN DEFAULT false,
  agent_can_view BOOLEAN DEFAULT false,
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_role_settings_chatbot ON chatbot_role_settings(chatbot_id);

-- Migrar connection_id existente para chatbot_connections
INSERT INTO chatbot_connections (chatbot_id, connection_id)
SELECT id, connection_id FROM chatbots WHERE connection_id IS NOT NULL
ON CONFLICT DO NOTHING;
`;

// Step 15: Chatbot Team Assignment & Keywords
const step15ChatbotTeamKeywords = `
-- Atendente padrão do chatbot (recebe transferências)
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS default_agent_id UUID REFERENCES users(id);

-- Palavras-chave para ativação automática do fluxo
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS trigger_keywords TEXT[] DEFAULT '{}';
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS trigger_enabled BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_chatbots_trigger_keywords ON chatbots USING GIN(trigger_keywords);
CREATE INDEX IF NOT EXISTS idx_chatbots_default_agent ON chatbots(default_agent_id);

-- Tabela de equipe de atendentes do chatbot
CREATE TABLE IF NOT EXISTS chatbot_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(chatbot_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_agents_chatbot ON chatbot_agents(chatbot_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_agents_user ON chatbot_agents(user_id);

-- Sessões de fluxo ativas em conversas (para encaminhamento manual)
CREATE TABLE IF NOT EXISTS conversation_flows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  chatbot_id UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
  current_node_id TEXT,
  variables JSONB DEFAULT '{}',
  started_by UUID REFERENCES users(id),
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  completed_at TIMESTAMP WITH TIME ZONE,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled', 'transferred')),
  
  UNIQUE(conversation_id) -- apenas um fluxo ativo por conversa
);

CREATE INDEX IF NOT EXISTS idx_conversation_flows_conversation ON conversation_flows(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_flows_chatbot ON conversation_flows(chatbot_id);
CREATE INDEX IF NOT EXISTS idx_conversation_flows_status ON conversation_flows(status);
`;

// Step 16: Independent Flows System
const step16IndependentFlows = `
-- Fluxos independentes (separados dos chatbots)
CREATE TABLE IF NOT EXISTS flows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  
  name VARCHAR(255) NOT NULL,
  description TEXT,
  
  -- Ativação por palavra-chave
  trigger_enabled BOOLEAN DEFAULT false,
  trigger_keywords TEXT[] DEFAULT '{}',
  trigger_match_mode VARCHAR(20) DEFAULT 'exact' CHECK (trigger_match_mode IN ('exact', 'contains', 'starts_with')),
  
  -- Status
  is_active BOOLEAN DEFAULT true,
  is_draft BOOLEAN DEFAULT true,
  
  -- Conexões vinculadas
  connection_ids UUID[] DEFAULT '{}',
  
  -- Metadata
  version INTEGER DEFAULT 1,
  last_edited_by UUID REFERENCES users(id),
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flows_organization ON flows(organization_id);
CREATE INDEX IF NOT EXISTS idx_flows_active ON flows(is_active);
CREATE INDEX IF NOT EXISTS idx_flows_trigger_keywords ON flows USING GIN(trigger_keywords);

-- Nós do fluxo
CREATE TABLE IF NOT EXISTS flow_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  
  node_id VARCHAR(100) NOT NULL,
  node_type VARCHAR(50) NOT NULL,
  name VARCHAR(255),
  
  position_x INTEGER DEFAULT 0,
  position_y INTEGER DEFAULT 0,
  
  content JSONB DEFAULT '{}',
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(flow_id, node_id)
);

CREATE INDEX IF NOT EXISTS idx_flow_nodes_flow ON flow_nodes(flow_id);

-- Arestas do fluxo (conexões entre nós)
CREATE TABLE IF NOT EXISTS flow_edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  
  edge_id VARCHAR(100) NOT NULL,
  source_node_id VARCHAR(100) NOT NULL,
  target_node_id VARCHAR(100) NOT NULL,
  source_handle VARCHAR(50),
  target_handle VARCHAR(50),
  
  label VARCHAR(255),
  edge_type VARCHAR(50) DEFAULT 'default',
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(flow_id, edge_id)
);

CREATE INDEX IF NOT EXISTS idx_flow_edges_flow ON flow_edges(flow_id);

-- Sessões de execução do fluxo (necessário para continuar após Input/Menu via webhooks)
CREATE TABLE IF NOT EXISTS flow_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  contact_phone VARCHAR(50) NOT NULL,

  -- Estado atual
  current_node_id VARCHAR(100) NOT NULL DEFAULT 'start',
  variables JSONB DEFAULT '{}'::jsonb,

  -- Controle
  is_active BOOLEAN DEFAULT true,
  started_by UUID REFERENCES users(id),
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_interaction_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE
);

-- Backward/forward compatibility (for existing DBs)
DO $$ BEGIN
  ALTER TABLE flow_sessions ADD COLUMN IF NOT EXISTS last_interaction_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  ALTER TABLE flow_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  ALTER TABLE flow_sessions ADD COLUMN IF NOT EXISTS wait_response_timeout TIMESTAMP WITH TIME ZONE;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Apenas uma sessão ativa por conversa (permite ON CONFLICT (conversation_id) WHERE is_active = true)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_flow_sessions_active_conversation
  ON flow_sessions(conversation_id)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_flow_sessions_flow ON flow_sessions(flow_id);
CREATE INDEX IF NOT EXISTS idx_flow_sessions_conversation ON flow_sessions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_flow_sessions_active ON flow_sessions(is_active);

-- Histórico de versões do fluxo
CREATE TABLE IF NOT EXISTS flow_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  
  nodes_data JSONB NOT NULL,
  edges_data JSONB NOT NULL,
  
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  UNIQUE(flow_id, version)
);

CREATE INDEX IF NOT EXISTS idx_flow_versions_flow ON flow_versions(flow_id);

-- Vincular chatbot a um fluxo
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS linked_flow_id UUID REFERENCES flows(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_chatbots_linked_flow ON chatbots(linked_flow_id);
`;

// Step 18: CRM System
const step18CRM = `
-- CRM User Groups
CREATE TABLE IF NOT EXISTS crm_user_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, name)
);

CREATE TABLE IF NOT EXISTS crm_user_group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID REFERENCES crm_user_groups(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    is_supervisor BOOLEAN DEFAULT false,
    can_view_all BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(group_id, user_id)
);
ALTER TABLE crm_user_group_members ADD COLUMN IF NOT EXISTS can_view_all BOOLEAN DEFAULT false;

-- CRM Funnels
CREATE TABLE IF NOT EXISTS crm_funnels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    color VARCHAR(20) DEFAULT '#6366f1',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, name)
);

CREATE TABLE IF NOT EXISTS crm_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    funnel_id UUID REFERENCES crm_funnels(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(20) DEFAULT '#6366f1',
    position INTEGER NOT NULL DEFAULT 0,
    inactivity_hours INTEGER DEFAULT 24,
    inactivity_color VARCHAR(20) DEFAULT '#ef4444',
    is_final BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CRM Companies
CREATE TABLE IF NOT EXISTS crm_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    cnpj VARCHAR(20),
    email VARCHAR(255),
    phone VARCHAR(50),
    website VARCHAR(500),
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(50),
    zip_code VARCHAR(20),
    notes TEXT,
    custom_fields JSONB DEFAULT '{}',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CRM Deals
CREATE TABLE IF NOT EXISTS crm_deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    funnel_id UUID REFERENCES crm_funnels(id) ON DELETE CASCADE NOT NULL,
    stage_id UUID REFERENCES crm_stages(id) ON DELETE SET NULL,
    -- Ordering within a stage (Kanban drag & drop)
    position INTEGER NOT NULL DEFAULT 0,
    company_id UUID REFERENCES crm_companies(id) ON DELETE CASCADE NOT NULL,
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    group_id UUID REFERENCES crm_user_groups(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    value DECIMAL(15, 2) DEFAULT 0,
    probability INTEGER DEFAULT 50,
    expected_close_date DATE,
    status VARCHAR(20) DEFAULT 'open',
    won_at TIMESTAMP WITH TIME ZONE,
    lost_at TIMESTAMP WITH TIME ZONE,
    lost_reason TEXT,
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_opened_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    description TEXT,
    tags TEXT[],
    custom_fields JSONB DEFAULT '{}',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Ensure organization_id exists for older databases
DO $$ BEGIN
    ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Backfill organization_id for existing deals that have NULL
UPDATE crm_deals d
SET organization_id = (
  SELECT om.organization_id FROM organization_members om WHERE om.user_id = d.created_by LIMIT 1
)
WHERE d.organization_id IS NULL AND d.created_by IS NOT NULL;

-- Ensure position exists for older databases (and backfill a stable order)
DO $$ BEGIN
    ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

DO $$
DECLARE
  total_count BIGINT;
  zero_count BIGINT;
BEGIN
  -- If the column is newly added, all rows will be 0. Backfill a deterministic order.
  SELECT COUNT(*) INTO total_count FROM crm_deals;
  SELECT COUNT(*) INTO zero_count FROM crm_deals WHERE position = 0;

  IF total_count > 0 AND zero_count = total_count THEN
    WITH ranked AS (
      SELECT id,
             ROW_NUMBER() OVER (
               PARTITION BY organization_id, stage_id
               ORDER BY created_at ASC, id ASC
             ) - 1 AS new_pos
      FROM crm_deals
      WHERE stage_id IS NOT NULL
    )
    UPDATE crm_deals d
    SET position = r.new_pos
    FROM ranked r
    WHERE d.id = r.id;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS crm_deal_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE NOT NULL,
    is_primary BOOLEAN DEFAULT false,
    role VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(deal_id, contact_id)
);

CREATE TABLE IF NOT EXISTS crm_company_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES crm_companies(id) ON DELETE CASCADE NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE NOT NULL,
    is_primary BOOLEAN DEFAULT false,
    role VARCHAR(100),
    email VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(company_id, contact_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_company_contacts_company ON crm_company_contacts(company_id);
CREATE INDEX IF NOT EXISTS idx_crm_company_contacts_contact ON crm_company_contacts(contact_id);

CREATE TABLE IF NOT EXISTS crm_deal_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_name_snapshot VARCHAR(255),
    action VARCHAR(50) NOT NULL,
    from_value TEXT,
    to_value TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add user_name_snapshot if missing (migration)
DO $$ BEGIN
  ALTER TABLE crm_deal_history ADD COLUMN IF NOT EXISTS user_name_snapshot VARCHAR(255);
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- CRM Tasks
CREATE TABLE IF NOT EXISTS crm_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE,
    company_id UUID REFERENCES crm_companies(id) ON DELETE CASCADE,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(50) DEFAULT 'task',
    priority VARCHAR(20) DEFAULT 'medium',
    due_date TIMESTAMP WITH TIME ZONE,
    reminder_at TIMESTAMP WITH TIME ZONE,
    reminder_minutes INTEGER DEFAULT NULL,
    reminder_whatsapp BOOLEAN DEFAULT false,
    reminder_popup BOOLEAN DEFAULT true,
    reminder_sent BOOLEAN DEFAULT false,
    status VARCHAR(20) DEFAULT 'pending',
    completed_at TIMESTAMP WITH TIME ZONE,
    completed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CRM Indexes
CREATE INDEX IF NOT EXISTS idx_crm_user_groups_org ON crm_user_groups(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_user_group_members_group ON crm_user_group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_crm_user_group_members_user ON crm_user_group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_crm_funnels_org ON crm_funnels(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_stages_funnel ON crm_stages(funnel_id);
CREATE INDEX IF NOT EXISTS idx_crm_companies_org ON crm_companies(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_org ON crm_deals(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_funnel ON crm_deals(funnel_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_stage ON crm_deals(stage_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_company ON crm_deals(company_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_owner ON crm_deals(owner_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_status ON crm_deals(status);
CREATE INDEX IF NOT EXISTS idx_crm_deals_activity ON crm_deals(last_activity_at);
CREATE INDEX IF NOT EXISTS idx_crm_deals_stage_position ON crm_deals(organization_id, stage_id, position);
CREATE INDEX IF NOT EXISTS idx_crm_deal_contacts_deal ON crm_deal_contacts(deal_id);
CREATE INDEX IF NOT EXISTS idx_crm_deal_history_deal ON crm_deal_history(deal_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_org ON crm_tasks(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_deal ON crm_tasks(deal_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_assigned ON crm_tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_due ON crm_tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_status ON crm_tasks(status);

-- Deal Attachments
CREATE TABLE IF NOT EXISTS crm_deal_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(500) NOT NULL,
    url TEXT NOT NULL,
    mimetype VARCHAR(200) DEFAULT 'application/octet-stream',
    size BIGINT DEFAULT 0,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_deal_attachments_deal ON crm_deal_attachments(deal_id);
`;

// Step 19: CRM Configuration (Task Types, Segments, Custom Fields)
const step19CRMConfig = `
-- Task Types (Global + Organization-specific)
CREATE TABLE IF NOT EXISTS crm_task_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(50) DEFAULT 'check-square',
    color VARCHAR(20) DEFAULT '#6366f1',
    is_global BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    position INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add unique constraint for global task types (only one per name when is_global=true)
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_task_types_global_name 
  ON crm_task_types (name) WHERE is_global = true;

-- Add unique constraint for organization task types
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_task_types_org_name 
  ON crm_task_types (organization_id, name) WHERE organization_id IS NOT NULL;

-- Segments/Tags for Deals
CREATE TABLE IF NOT EXISTS crm_segments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(20) DEFAULT '#6366f1',
    description TEXT,
    is_global BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    position INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Deal Segments (Many-to-Many)
CREATE TABLE IF NOT EXISTS crm_deal_segments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    segment_id UUID REFERENCES crm_segments(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(deal_id, segment_id)
);

-- Custom Fields Definition
CREATE TABLE IF NOT EXISTS crm_custom_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    entity_type VARCHAR(50) NOT NULL, -- 'deal', 'company', 'task'
    field_name VARCHAR(100) NOT NULL,
    field_label VARCHAR(200) NOT NULL,
    field_type VARCHAR(50) DEFAULT 'text', -- text, number, date, select, multiselect, boolean
    options JSONB, -- for select/multiselect
    is_required BOOLEAN DEFAULT false,
    is_global BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    position INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_crm_task_types_org ON crm_task_types(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_segments_org ON crm_segments(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_deal_segments_deal ON crm_deal_segments(deal_id);
CREATE INDEX IF NOT EXISTS idx_crm_deal_segments_segment ON crm_deal_segments(segment_id);
CREATE INDEX IF NOT EXISTS idx_crm_custom_fields_org ON crm_custom_fields(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_custom_fields_entity ON crm_custom_fields(entity_type);

-- Insert default global task types (with conflict handling)
INSERT INTO crm_task_types (name, icon, color, is_global, position) VALUES
    ('Tarefa', 'check-square', '#6366f1', true, 0),
    ('Ligação', 'phone', '#22c55e', true, 1),
    ('E-mail', 'mail', '#f59e0b', true, 2),
    ('Reunião', 'calendar', '#8b5cf6', true, 3),
    ('WhatsApp', 'message-circle', '#25d366', true, 4),
    ('Follow-up', 'repeat', '#ec4899', true, 5)
ON CONFLICT (name) WHERE is_global = true DO NOTHING;

-- Loss Reasons (motivos de perda)
CREATE TABLE IF NOT EXISTS crm_loss_reasons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    position INTEGER DEFAULT 0,
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_loss_reasons_org ON crm_loss_reasons(organization_id);

-- Cleanup duplicate global loss reasons (in case init ran multiple times)
DELETE FROM crm_loss_reasons
WHERE id IN (
  SELECT id FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY name ORDER BY created_at ASC) AS rn
    FROM crm_loss_reasons
    WHERE organization_id IS NULL
  ) t
  WHERE rn > 1
);

-- Unique constraints to prevent duplicates
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_loss_reasons_global_name
  ON crm_loss_reasons (name) WHERE organization_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_loss_reasons_org_name
  ON crm_loss_reasons (organization_id, name) WHERE organization_id IS NOT NULL;

-- Add loss_reason_id to crm_deals if not exists
DO $$ BEGIN
    ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS loss_reason_id UUID REFERENCES crm_loss_reasons(id) ON DELETE SET NULL;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Insert default loss reasons
INSERT INTO crm_loss_reasons (name, description, is_active, position) VALUES
    ('Preço muito alto', 'Cliente achou o valor elevado para o orçamento disponível', true, 0),
    ('Optou pela concorrência', 'Cliente escolheu um concorrente', true, 1),
    ('Sem orçamento', 'Cliente não possui verba disponível no momento', true, 2),
    ('Timing inadequado', 'O momento não é propício para a compra', true, 3),
    ('Não respondeu', 'Cliente parou de responder às tentativas de contato', true, 4),
    ('Mudança de prioridades', 'O projeto/necessidade deixou de ser prioridade', true, 5),
    ('Proposta não atende', 'Produto/serviço não atende às necessidades do cliente', true, 6)
ON CONFLICT (name) WHERE organization_id IS NULL DO NOTHING;
`;

// Step 17: Departments / Queues System (depends on organizations, users, conversations)
// NOTE: This was previously defined only in a standalone SQL file, but not executed
// during initDatabase(). If the tables don't exist, /api/departments will 500.
const step17Departments = `
-- Schema para sistema de Filas/Departamentos de Atendimento
-- Cada organização pode ter múltiplos departamentos
-- Cada usuário pode pertencer a múltiplos departamentos

-- Tabela de departamentos/filas
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,

  name VARCHAR(100) NOT NULL,
  description TEXT,
  color VARCHAR(7) DEFAULT '#6366f1',
  icon VARCHAR(50) DEFAULT 'users',

  is_active BOOLEAN DEFAULT true,

  max_concurrent_chats INTEGER DEFAULT 5,
  auto_assign BOOLEAN DEFAULT false,

  business_hours_enabled BOOLEAN DEFAULT false,
  business_hours_start TIME DEFAULT '08:00',
  business_hours_end TIME DEFAULT '18:00',
  business_days INTEGER[] DEFAULT ARRAY[1,2,3,4,5],

  welcome_message TEXT,
  offline_message TEXT,
  queue_message TEXT DEFAULT 'Você está na fila de espera. Em breve um atendente irá te atender.',

  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  UNIQUE(organization_id, name)
);

-- Índices para departments
CREATE INDEX IF NOT EXISTS idx_departments_organization ON departments(organization_id);
CREATE INDEX IF NOT EXISTS idx_departments_active ON departments(is_active);

-- Tabela de membros do departamento (relação N:N entre users e departments)
CREATE TABLE IF NOT EXISTS department_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  role VARCHAR(20) DEFAULT 'agent' CHECK (role IN ('supervisor', 'agent')),

  is_available BOOLEAN DEFAULT true,
  current_chats INTEGER DEFAULT 0,

  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  UNIQUE(department_id, user_id)
);

-- Índices para department_members
CREATE INDEX IF NOT EXISTS idx_department_members_department ON department_members(department_id);
CREATE INDEX IF NOT EXISTS idx_department_members_user ON department_members(user_id);
CREATE INDEX IF NOT EXISTS idx_department_members_available ON department_members(is_available);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_department_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_departments_updated_at ON departments;
CREATE TRIGGER trigger_departments_updated_at
  BEFORE UPDATE ON departments
  FOR EACH ROW
  EXECUTE FUNCTION update_department_updated_at();
`;

// Step 17b: Add department_id to conversations (separate step to avoid dependency issues)
const step17bDepartmentConversations = `
-- Adicionar coluna de departamento na tabela de conversas (se não existir)
DO $$ BEGIN
  ALTER TABLE conversations ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
EXCEPTION
  WHEN undefined_table THEN null;
  WHEN undefined_column THEN null;
END $$;

-- Índice para buscar conversas por departamento
CREATE INDEX IF NOT EXISTS idx_conversations_department ON conversations(department_id);
`;

// Step 20: CRM Migrations (additional columns)
const step20CRMMigrations = `
-- Add has_crm to plans table
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_crm BOOLEAN DEFAULT true;
EXCEPTION
  WHEN duplicate_column THEN null;
END $$;

-- Add segment_id to crm_companies (linking company to a segment)
DO $$ BEGIN
  ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS segment_id UUID REFERENCES crm_segments(id) ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_column THEN null;
  WHEN undefined_table THEN null;
END $$;

-- Index for segment lookup on companies
CREATE INDEX IF NOT EXISTS idx_crm_companies_segment ON crm_companies(segment_id);
`;

// Step 21: CRM Prospects
const step21Prospects = `
-- Prospects table for simple lead management before conversion to deals
CREATE TABLE IF NOT EXISTS crm_prospects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    source VARCHAR(100),
    city VARCHAR(100),
    state VARCHAR(50),
    address TEXT,
    zip_code VARCHAR(20),
    is_company BOOLEAN DEFAULT false,
    custom_fields JSONB DEFAULT '{}',
    converted_at TIMESTAMP WITH TIME ZONE,
    converted_deal_id UUID REFERENCES crm_deals(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, phone)
);

-- Add new columns if not exists
DO $$ BEGIN
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS custom_fields JSONB DEFAULT '{}';
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS city VARCHAR(100);
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS state VARCHAR(50);
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS address TEXT;
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS zip_code VARCHAR(20);
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS is_company BOOLEAN DEFAULT false;
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS email VARCHAR(255);
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS company VARCHAR(255);
    ALTER TABLE crm_prospects ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Indexes for prospects
CREATE INDEX IF NOT EXISTS idx_crm_prospects_org ON crm_prospects(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_prospects_phone ON crm_prospects(phone);
CREATE INDEX IF NOT EXISTS idx_crm_prospects_converted ON crm_prospects(converted_at);

-- Prospect custom field definitions per organization
CREATE TABLE IF NOT EXISTS crm_prospect_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    field_key VARCHAR(100) NOT NULL,
    field_label VARCHAR(255) NOT NULL,
    field_type VARCHAR(50) DEFAULT 'text',
    is_required BOOLEAN DEFAULT false,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, field_key)
);

CREATE INDEX IF NOT EXISTS idx_crm_prospect_fields_org ON crm_prospect_fields(organization_id);
`;

// ============================================
// STEP 22: CRM AUTOMATION
// ============================================
const step22CRMAutomation = `
-- CRM Stage Automations (one per stage)
CREATE TABLE IF NOT EXISTS crm_stage_automations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stage_id UUID REFERENCES crm_stages(id) ON DELETE CASCADE NOT NULL UNIQUE,
    flow_id UUID REFERENCES flows(id) ON DELETE SET NULL,
    wait_hours INTEGER NOT NULL DEFAULT 24,
    next_stage_id UUID REFERENCES crm_stages(id) ON DELETE SET NULL,
    fallback_funnel_id UUID REFERENCES crm_funnels(id) ON DELETE SET NULL,
    fallback_stage_id UUID REFERENCES crm_stages(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true,
    execute_immediately BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CRM Deal Automations (active automation per deal)
CREATE TABLE IF NOT EXISTS crm_deal_automations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    stage_id UUID REFERENCES crm_stages(id) ON DELETE CASCADE NOT NULL,
    automation_id UUID REFERENCES crm_stage_automations(id) ON DELETE SET NULL,
    status VARCHAR(20) DEFAULT 'pending',
    flow_id UUID REFERENCES flows(id) ON DELETE SET NULL,
    flow_session_id UUID,
    flow_sent_at TIMESTAMP WITH TIME ZONE,
    wait_until TIMESTAMP WITH TIME ZONE,
    responded_at TIMESTAMP WITH TIME ZONE,
    moved_at TIMESTAMP WITH TIME ZONE,
    next_stage_id UUID REFERENCES crm_stages(id) ON DELETE SET NULL,
    contact_phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CRM Automation Logs
CREATE TABLE IF NOT EXISTS crm_automation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_automation_id UUID REFERENCES crm_deal_automations(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
    action VARCHAR(50) NOT NULL,
    details JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for CRM Automation
CREATE INDEX IF NOT EXISTS idx_crm_stage_automations_stage ON crm_stage_automations(stage_id);
CREATE INDEX IF NOT EXISTS idx_crm_stage_automations_flow ON crm_stage_automations(flow_id);
CREATE INDEX IF NOT EXISTS idx_crm_deal_automations_deal ON crm_deal_automations(deal_id);
CREATE INDEX IF NOT EXISTS idx_crm_deal_automations_status ON crm_deal_automations(status);
CREATE INDEX IF NOT EXISTS idx_crm_deal_automations_wait ON crm_deal_automations(wait_until);
CREATE INDEX IF NOT EXISTS idx_crm_deal_automations_phone ON crm_deal_automations(contact_phone);
CREATE INDEX IF NOT EXISTS idx_crm_automation_logs_deal ON crm_automation_logs(deal_id);
`;

// ============================================
// STEP 23: EMAIL SYSTEM
// ============================================
const step23Email = `
-- Email SMTP configs (organization level)
CREATE TABLE IF NOT EXISTS email_smtp_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL UNIQUE,
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL DEFAULT 587,
    secure BOOLEAN DEFAULT true,
    username VARCHAR(255) NOT NULL,
    password_encrypted TEXT NOT NULL,
    from_name VARCHAR(255) NOT NULL,
    from_email VARCHAR(255) NOT NULL,
    reply_to VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    last_verified_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Email SMTP configs (user level - overrides org)
CREATE TABLE IF NOT EXISTS email_user_smtp_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL DEFAULT 587,
    secure BOOLEAN DEFAULT true,
    username VARCHAR(255) NOT NULL,
    password_encrypted TEXT NOT NULL,
    from_name VARCHAR(255) NOT NULL,
    from_email VARCHAR(255) NOT NULL,
    reply_to VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    last_verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, organization_id)
);

-- Email templates
CREATE TABLE IF NOT EXISTS email_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100) DEFAULT 'general',
    subject VARCHAR(500) NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT,
    available_variables TEXT[] DEFAULT ARRAY['nome', 'email', 'telefone', 'empresa'],
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Email queue
CREATE TABLE IF NOT EXISTS email_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    template_id UUID REFERENCES email_templates(id) ON DELETE SET NULL,
    to_email VARCHAR(255) NOT NULL,
    to_name VARCHAR(255),
    cc TEXT[],
    bcc TEXT[],
    subject VARCHAR(500) NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT,
    context_type VARCHAR(50),
    context_id UUID,
    variables JSONB DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'pending',
    priority INTEGER DEFAULT 5,
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    scheduled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Email history
CREATE TABLE IF NOT EXISTS email_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    queue_id UUID REFERENCES email_queue(id) ON DELETE SET NULL,
    sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    to_email VARCHAR(255) NOT NULL,
    subject VARCHAR(500) NOT NULL,
    context_type VARCHAR(50),
    context_id UUID,
    status VARCHAR(20) NOT NULL,
    error_message TEXT,
    opened_at TIMESTAMP WITH TIME ZONE,
    clicked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for email system
CREATE INDEX IF NOT EXISTS idx_email_smtp_configs_org ON email_smtp_configs(organization_id);
CREATE INDEX IF NOT EXISTS idx_email_user_smtp_configs_user ON email_user_smtp_configs(user_id);
CREATE INDEX IF NOT EXISTS idx_email_templates_org ON email_templates(organization_id);
CREATE INDEX IF NOT EXISTS idx_email_templates_category ON email_templates(category);
CREATE INDEX IF NOT EXISTS idx_email_queue_status ON email_queue(status);
CREATE INDEX IF NOT EXISTS idx_email_queue_scheduled ON email_queue(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_email_history_org ON email_history(organization_id);
CREATE INDEX IF NOT EXISTS idx_email_history_context ON email_history(context_type, context_id);
`;

// ============================================
// STEP 24: GOOGLE CALENDAR INTEGRATION
// ============================================
const step24GoogleCalendar = `
-- Google OAuth tokens
CREATE TABLE IF NOT EXISTS google_oauth_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL UNIQUE,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    token_type VARCHAR(50) DEFAULT 'Bearer',
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    scope TEXT,
    google_email VARCHAR(255),
    google_name VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    last_sync_at TIMESTAMP WITH TIME ZONE,
    last_error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Google Calendar events mapping
CREATE TABLE IF NOT EXISTS google_calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    crm_task_id UUID REFERENCES crm_tasks(id) ON DELETE CASCADE,
    crm_deal_id UUID REFERENCES crm_deals(id) ON DELETE SET NULL,
    google_event_id VARCHAR(255) NOT NULL,
    google_calendar_id VARCHAR(255) DEFAULT 'primary',
    event_summary VARCHAR(500),
    event_start TIMESTAMP WITH TIME ZONE,
    event_end TIMESTAMP WITH TIME ZONE,
    meet_link VARCHAR(500),
    sync_status VARCHAR(20) DEFAULT 'synced',
    last_synced_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, crm_task_id)
);

-- Add new columns if not exists (migration for existing databases)
DO $$ BEGIN
    ALTER TABLE google_calendar_events ADD COLUMN IF NOT EXISTS event_summary VARCHAR(500);
    ALTER TABLE google_calendar_events ADD COLUMN IF NOT EXISTS event_start TIMESTAMP WITH TIME ZONE;
    ALTER TABLE google_calendar_events ADD COLUMN IF NOT EXISTS event_end TIMESTAMP WITH TIME ZONE;
    ALTER TABLE google_calendar_events ADD COLUMN IF NOT EXISTS meet_link VARCHAR(500);
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- Add unique constraint on google_event_id if not exists
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'google_calendar_events_user_id_google_event_id_key'
    ) THEN
        ALTER TABLE google_calendar_events ADD CONSTRAINT google_calendar_events_user_id_google_event_id_key UNIQUE (user_id, google_event_id);
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_google_oauth_user ON google_oauth_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_google_calendar_events_user ON google_calendar_events(user_id);
CREATE INDEX IF NOT EXISTS idx_google_calendar_events_task ON google_calendar_events(crm_task_id);
CREATE INDEX IF NOT EXISTS idx_google_calendar_events_deal ON google_calendar_events(crm_deal_id);
CREATE INDEX IF NOT EXISTS idx_google_calendar_events_start ON google_calendar_events(event_start);
`;

// ============================================
// STEP 25: AI AGENTS MODULE
// ============================================
const step25AIAgents = `
-- Enum for AI provider
DO $$ BEGIN
  CREATE TYPE agent_ai_provider AS ENUM ('openai', 'gemini');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Enum for knowledge source type
DO $$ BEGIN
  CREATE TYPE knowledge_source_type AS ENUM ('file', 'url', 'text');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Enum for processing status
DO $$ BEGIN
  CREATE TYPE processing_status AS ENUM ('pending', 'processing', 'completed', 'failed');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Enum for agent capabilities
DO $$ BEGIN
  CREATE TYPE agent_capability AS ENUM (
    'respond_messages',
    'read_files',
    'schedule_meetings',
    'create_deals',
    'suggest_actions',
    'generate_content',
    'summarize_history',
    'qualify_leads',
    'manage_tasks',
    'google_calendar',
    'call_agent',
    'manage_expenses'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Add new enum values if they don't exist
DO $$ BEGIN
  ALTER TYPE agent_capability ADD VALUE IF NOT EXISTS 'manage_tasks';
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TYPE agent_capability ADD VALUE IF NOT EXISTS 'google_calendar';
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TYPE agent_capability ADD VALUE IF NOT EXISTS 'call_agent';
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TYPE agent_capability ADD VALUE IF NOT EXISTS 'manage_expenses';
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- AI Agents main table
CREATE TABLE IF NOT EXISTS ai_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  avatar_url TEXT,
  is_active BOOLEAN DEFAULT true,
  ai_provider agent_ai_provider NOT NULL DEFAULT 'openai',
  ai_model VARCHAR(100) NOT NULL DEFAULT 'gpt-4o-mini',
  ai_api_key TEXT,
  system_prompt TEXT NOT NULL DEFAULT 'Você é um assistente virtual prestativo e profissional.',
  personality_traits JSONB DEFAULT '[]',
  language VARCHAR(10) DEFAULT 'pt-BR',
  temperature DECIMAL(2,1) DEFAULT 0.7,
  max_tokens INTEGER DEFAULT 1000,
  context_window INTEGER DEFAULT 10,
  capabilities agent_capability[] DEFAULT ARRAY['respond_messages']::agent_capability[],
  greeting_message TEXT,
  fallback_message TEXT DEFAULT 'Desculpe, não consegui entender. Pode reformular sua pergunta?',
  handoff_message TEXT DEFAULT 'Vou transferir você para um atendente humano.',
  handoff_keywords TEXT[] DEFAULT ARRAY['humano', 'atendente', 'pessoa'],
  auto_handoff_after_failures INTEGER DEFAULT 3,
  default_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  default_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  lead_scoring_criteria JSONB DEFAULT '{}',
  auto_create_deal_funnel_id UUID,
  auto_create_deal_stage_id UUID,
  total_conversations INTEGER DEFAULT 0,
  total_messages INTEGER DEFAULT 0,
  avg_response_time_ms INTEGER,
  satisfaction_score DECIMAL(3,2),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Google Calendar connection for agents (which user's calendar to use)
DO $$ BEGIN
  ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS google_calendar_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS call_agent_config JSONB DEFAULT '{}';
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS notify_external_enabled BOOLEAN DEFAULT false;
  ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS notify_external_phone VARCHAR(50);
  ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS notify_external_summary BOOLEAN DEFAULT true;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Knowledge sources
CREATE TABLE IF NOT EXISTS ai_knowledge_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  source_type knowledge_source_type NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  source_content TEXT NOT NULL,
  file_type VARCHAR(50),
  file_size INTEGER,
  original_filename VARCHAR(255),
  status processing_status DEFAULT 'pending',
  error_message TEXT,
  processed_at TIMESTAMP WITH TIME ZONE,
  chunk_count INTEGER DEFAULT 0,
  total_tokens INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  priority INTEGER DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Knowledge chunks for RAG
CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES ai_knowledge_sources(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  metadata JSONB DEFAULT '{}',
  token_count INTEGER,
  char_count INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Agent sessions
CREATE TABLE IF NOT EXISTS ai_agent_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  contact_phone VARCHAR(50),
  contact_name VARCHAR(255),
  is_active BOOLEAN DEFAULT true,
  context_variables JSONB DEFAULT '{}',
  lead_score INTEGER,
  qualification_data JSONB DEFAULT '{}',
  handoff_requested BOOLEAN DEFAULT false,
  handoff_at TIMESTAMP WITH TIME ZONE,
  handoff_to_user_id UUID REFERENCES users(id),
  handoff_reason TEXT,
  message_count INTEGER DEFAULT 0,
  failure_count INTEGER DEFAULT 0,
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_interaction_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE,
  paused_until TIMESTAMP WITH TIME ZONE,
  human_takeover BOOLEAN DEFAULT false,
  human_takeover_by UUID REFERENCES users(id),
  human_takeover_at TIMESTAMP WITH TIME ZONE
);

-- Agent messages
CREATE TABLE IF NOT EXISTS ai_agent_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES ai_agent_sessions(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content TEXT,
  media_type VARCHAR(50),
  media_url TEXT,
  knowledge_sources_used UUID[],
  context_chunks JSONB,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  tool_calls JSONB,
  tool_results JSONB,
  feedback_rating INTEGER CHECK (feedback_rating >= 1 AND feedback_rating <= 5),
  feedback_comment TEXT,
  processing_time_ms INTEGER,
  model_used VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Prompt templates
CREATE TABLE IF NOT EXISTS ai_prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(100),
  template TEXT NOT NULL,
  variables JSONB DEFAULT '[]',
  is_system BOOLEAN DEFAULT false,
  usage_count INTEGER DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Agent connections (WhatsApp)
CREATE TABLE IF NOT EXISTS ai_agent_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  mode VARCHAR(50) DEFAULT 'always',
  trigger_keywords TEXT[] DEFAULT ARRAY[]::TEXT[],
  business_hours_start TIME DEFAULT '08:00',
  business_hours_end TIME DEFAULT '18:00',
  business_days INTEGER[] DEFAULT ARRAY[1,2,3,4,5],
  is_active BOOLEAN DEFAULT true,
  priority INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(agent_id, connection_id)
);

-- Agent statistics
CREATE TABLE IF NOT EXISTS ai_agent_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  total_sessions INTEGER DEFAULT 0,
  total_messages INTEGER DEFAULT 0,
  total_tokens_used INTEGER DEFAULT 0,
  handoff_count INTEGER DEFAULT 0,
  avg_response_time_ms INTEGER,
  positive_feedback_count INTEGER DEFAULT 0,
  negative_feedback_count INTEGER DEFAULT 0,
  deals_created INTEGER DEFAULT 0,
  meetings_scheduled INTEGER DEFAULT 0,
  leads_qualified INTEGER DEFAULT 0,
  tasks_created INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(agent_id, date)
);

-- Add tasks_created column if not exists
DO $$ BEGIN
  ALTER TABLE ai_agent_stats ADD COLUMN IF NOT EXISTS tasks_created INTEGER DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Indexes for AI Agents
CREATE INDEX IF NOT EXISTS idx_ai_agents_organization ON ai_agents(organization_id);
CREATE INDEX IF NOT EXISTS idx_ai_agents_active ON ai_agents(is_active);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_sources_agent ON ai_knowledge_sources(agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_sources_status ON ai_knowledge_sources(status);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_chunks_source ON ai_knowledge_chunks(source_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_sessions_agent ON ai_agent_sessions(agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_sessions_conversation ON ai_agent_sessions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_sessions_active ON ai_agent_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_ai_agent_messages_session ON ai_agent_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_ai_prompt_templates_organization ON ai_prompt_templates(organization_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_connections_agent ON ai_agent_connections(agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_connections_connection ON ai_agent_connections(connection_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_stats_agent_date ON ai_agent_stats(agent_id, date);

-- Add has_ai_agents to plans if not exists
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_ai_agents BOOLEAN DEFAULT true;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Add ai_agents to organizations modules_enabled
UPDATE organizations 
SET modules_enabled = modules_enabled || '{"ai_agents": true}'::jsonb
WHERE modules_enabled IS NOT NULL 
  AND NOT (modules_enabled ? 'ai_agents');
`;

// ============================================
// STEP 26: EXTERNAL FORMS
// ============================================
const step26ExternalForms = `
-- Form definitions table
CREATE TABLE IF NOT EXISTS external_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  
  -- Basic info
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(100) NOT NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  
  -- Branding
  logo_url TEXT,
  primary_color VARCHAR(20) DEFAULT '#6366f1',
  background_color VARCHAR(20) DEFAULT '#ffffff',
  text_color VARCHAR(20) DEFAULT '#1f2937',
  button_text VARCHAR(100) DEFAULT 'Enviar',
  welcome_message TEXT DEFAULT 'Olá! Vamos começar?',
  
  -- Post-submission config
  thank_you_message TEXT DEFAULT 'Obrigado pelo contato! Em breve entraremos em contato.',
  redirect_url TEXT,
  trigger_flow_id UUID REFERENCES flows(id) ON DELETE SET NULL,
  connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
  
  -- Stats
  views_count INTEGER DEFAULT 0,
  submissions_count INTEGER DEFAULT 0,
  
  -- Metadata
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(organization_id, slug)
);

-- Form fields (customizable per form)
CREATE TABLE IF NOT EXISTS external_form_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id UUID NOT NULL REFERENCES external_forms(id) ON DELETE CASCADE,
  
  field_key VARCHAR(100) NOT NULL,
  field_label VARCHAR(255) NOT NULL,
  field_type VARCHAR(50) DEFAULT 'text',
  placeholder TEXT,
  is_required BOOLEAN DEFAULT false,
  validation_regex TEXT,
  options JSONB,
  position INTEGER DEFAULT 0,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(form_id, field_key)
);

-- Form submissions (leads captured)
CREATE TABLE IF NOT EXISTS external_form_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id UUID NOT NULL REFERENCES external_forms(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  
  -- Core captured data
  data JSONB NOT NULL DEFAULT '{}',
  
  -- Extracted standard fields for easy querying
  name VARCHAR(255),
  phone VARCHAR(50),
  email VARCHAR(255),
  city VARCHAR(100),
  state VARCHAR(50),
  
  -- Tracking
  ip_address INET,
  user_agent TEXT,
  referrer TEXT,
  utm_source VARCHAR(100),
  utm_medium VARCHAR(100),
  utm_campaign VARCHAR(100),
  
  -- Integration status
  prospect_id UUID REFERENCES crm_prospects(id),
  contact_id UUID REFERENCES chat_contacts(id),
  flow_session_id UUID,
  processed_at TIMESTAMPTZ,
  
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_external_forms_org ON external_forms(organization_id);
CREATE INDEX IF NOT EXISTS idx_external_forms_slug ON external_forms(slug);
CREATE INDEX IF NOT EXISTS idx_external_forms_active ON external_forms(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_external_form_fields_form ON external_form_fields(form_id);
CREATE INDEX IF NOT EXISTS idx_external_form_submissions_form ON external_form_submissions(form_id);
CREATE INDEX IF NOT EXISTS idx_external_form_submissions_org ON external_form_submissions(organization_id);
CREATE INDEX IF NOT EXISTS idx_external_form_submissions_phone ON external_form_submissions(phone);
CREATE INDEX IF NOT EXISTS idx_external_form_submissions_created ON external_form_submissions(created_at DESC);
`;

// ============================================
// STEP 27: LEAD DISTRIBUTION
// ============================================
const step27LeadDistribution = `
-- Adicionar colunas na tabela connections para controlar distribuição
DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS lead_distribution_enabled BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE connections ADD COLUMN IF NOT EXISTS lead_distribution_last_user_index INTEGER DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Tabela de usuários elegíveis para distribuição de leads em cada conexão
CREATE TABLE IF NOT EXISTS connection_lead_distribution (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    is_active BOOLEAN DEFAULT true,
    priority INTEGER DEFAULT 0,
    max_leads_per_day INTEGER,
    leads_today INTEGER DEFAULT 0,
    last_lead_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (connection_id, user_id)
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_connection_lead_dist_conn ON connection_lead_distribution(connection_id);
CREATE INDEX IF NOT EXISTS idx_connection_lead_dist_user ON connection_lead_distribution(user_id);
CREATE INDEX IF NOT EXISTS idx_connection_lead_dist_active ON connection_lead_distribution(is_active);

-- Tabela de log de distribuição
CREATE TABLE IF NOT EXISTS lead_distribution_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID REFERENCES connections(id) ON DELETE CASCADE NOT NULL,
    conversation_id UUID,
    contact_phone VARCHAR(50),
    contact_name VARCHAR(255),
    assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    distribution_method VARCHAR(20) DEFAULT 'round_robin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_dist_log_conn ON lead_distribution_log(connection_id);
CREATE INDEX IF NOT EXISTS idx_lead_dist_log_user ON lead_distribution_log(assigned_to_user_id);
CREATE INDEX IF NOT EXISTS idx_lead_dist_log_date ON lead_distribution_log(created_at);
`;

// Step 28: Lead Scoring
const step28LeadScoring = `
-- Lead scoring configuration per organization
CREATE TABLE IF NOT EXISTS lead_scoring_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    weight_response_time INTEGER DEFAULT 20,
    weight_engagement INTEGER DEFAULT 25,
    weight_profile_completeness INTEGER DEFAULT 15,
    weight_deal_value INTEGER DEFAULT 20,
    weight_funnel_progress INTEGER DEFAULT 10,
    weight_recency INTEGER DEFAULT 10,
    hot_threshold INTEGER DEFAULT 70,
    warm_threshold INTEGER DEFAULT 40,
    auto_update_on_message BOOLEAN DEFAULT true,
    auto_update_on_stage_change BOOLEAN DEFAULT true,
    recalculate_interval_hours INTEGER DEFAULT 24,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id)
);

-- Lead scores per deal
CREATE TABLE IF NOT EXISTS lead_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    deal_id UUID NOT NULL REFERENCES crm_deals(id) ON DELETE CASCADE,
    score INTEGER DEFAULT 0,
    score_label VARCHAR(10) DEFAULT 'cold',
    score_response_time INTEGER DEFAULT 0,
    score_engagement INTEGER DEFAULT 0,
    score_profile INTEGER DEFAULT 0,
    score_value INTEGER DEFAULT 0,
    score_funnel INTEGER DEFAULT 0,
    score_recency INTEGER DEFAULT 0,
    total_messages INTEGER DEFAULT 0,
    avg_response_time_minutes INTEGER,
    last_contact_response_at TIMESTAMP WITH TIME ZONE,
    profile_fields_filled INTEGER DEFAULT 0,
    profile_fields_total INTEGER DEFAULT 10,
    funnel_stages_completed INTEGER DEFAULT 0,
    funnel_stages_total INTEGER DEFAULT 1,
    ai_summary TEXT,
    ai_recommended_action TEXT,
    ai_analyzed_at TIMESTAMP WITH TIME ZONE,
    previous_score INTEGER,
    score_trend VARCHAR(10),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(deal_id)
);

-- Lead score history
CREATE TABLE IF NOT EXISTS lead_score_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES crm_deals(id) ON DELETE CASCADE,
    score INTEGER NOT NULL,
    score_label VARCHAR(10),
    trigger_event VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_lead_scores_org ON lead_scores(organization_id);
CREATE INDEX IF NOT EXISTS idx_lead_scores_deal ON lead_scores(deal_id);
CREATE INDEX IF NOT EXISTS idx_lead_scores_score ON lead_scores(score DESC);
CREATE INDEX IF NOT EXISTS idx_lead_scores_label ON lead_scores(score_label);
CREATE INDEX IF NOT EXISTS idx_lead_score_history_deal ON lead_score_history(deal_id);

-- Add columns to crm_deals
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'crm_deals' AND column_name = 'lead_score') THEN
        ALTER TABLE crm_deals ADD COLUMN lead_score INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'crm_deals' AND column_name = 'lead_score_label') THEN
        ALTER TABLE crm_deals ADD COLUMN lead_score_label VARCHAR(10) DEFAULT 'cold';
    END IF;
END $$;
`;

// Step 29: Conversation Summaries
const step29ConversationSummaries = `
-- Conversation summaries (AI-generated)
CREATE TABLE IF NOT EXISTS conversation_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    summary TEXT NOT NULL,
    key_points JSONB DEFAULT '[]',
    customer_sentiment VARCHAR(20),
    topics JSONB DEFAULT '[]',
    action_items JSONB DEFAULT '[]',
    resolution_status VARCHAR(20),
    messages_analyzed INTEGER DEFAULT 0,
    generated_by VARCHAR(50),
    ai_provider VARCHAR(20),
    ai_model VARCHAR(50),
    processing_time_ms INTEGER,
    triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(conversation_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_conv_summaries_org ON conversation_summaries(organization_id);
CREATE INDEX IF NOT EXISTS idx_conv_summaries_conv ON conversation_summaries(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conv_summaries_sentiment ON conversation_summaries(customer_sentiment);

-- Add columns to conversations
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'conversations' AND column_name = 'ai_summary') THEN
        ALTER TABLE conversations ADD COLUMN ai_summary TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'conversations' AND column_name = 'ai_sentiment') THEN
        ALTER TABLE conversations ADD COLUMN ai_sentiment VARCHAR(20);
    END IF;
END $$;
`;

// Step 30: Nurturing Sequences
const step30NurturingSequences = `
-- Nurturing sequences
CREATE TABLE IF NOT EXISTS nurturing_sequences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    trigger_type VARCHAR(50) NOT NULL DEFAULT 'manual',
    trigger_config JSONB DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    pause_on_reply BOOLEAN DEFAULT true,
    pause_on_deal_won BOOLEAN DEFAULT true,
    exit_on_reply BOOLEAN DEFAULT false,
    contacts_enrolled INTEGER DEFAULT 0,
    contacts_completed INTEGER DEFAULT 0,
    contacts_converted INTEGER DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Sequence steps
CREATE TABLE IF NOT EXISTS nurturing_sequence_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sequence_id UUID NOT NULL REFERENCES nurturing_sequences(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL DEFAULT 1,
    delay_value INTEGER NOT NULL DEFAULT 1,
    delay_unit VARCHAR(20) NOT NULL DEFAULT 'days',
    channel VARCHAR(20) NOT NULL,
    whatsapp_content TEXT,
    whatsapp_media_url TEXT,
    whatsapp_media_type VARCHAR(50),
    email_subject VARCHAR(500),
    email_body TEXT,
    email_template_id UUID,
    conditions JSONB DEFAULT '{}',
    skip_if_replied BOOLEAN DEFAULT true,
    sent_count INTEGER DEFAULT 0,
    opened_count INTEGER DEFAULT 0,
    clicked_count INTEGER DEFAULT 0,
    replied_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(sequence_id, step_order)
);

-- Enrollments
CREATE TABLE IF NOT EXISTS nurturing_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sequence_id UUID NOT NULL REFERENCES nurturing_sequences(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    contact_phone VARCHAR(50),
    contact_email VARCHAR(255),
    contact_name VARCHAR(255),
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    deal_id UUID,
    current_step INTEGER DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    pause_reason VARCHAR(100),
    next_step_at TIMESTAMP WITH TIME ZONE,
    enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    paused_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    variables JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Step logs
CREATE TABLE IF NOT EXISTS nurturing_step_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id UUID NOT NULL REFERENCES nurturing_enrollments(id) ON DELETE CASCADE,
    step_id UUID NOT NULL REFERENCES nurturing_sequence_steps(id) ON DELETE CASCADE,
    channel VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL,
    error_message TEXT,
    sent_at TIMESTAMP WITH TIME ZONE,
    opened_at TIMESTAMP WITH TIME ZONE,
    clicked_at TIMESTAMP WITH TIME ZONE,
    replied_at TIMESTAMP WITH TIME ZONE,
    message_id VARCHAR(255),
    email_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_sequences_org ON nurturing_sequences(organization_id);
CREATE INDEX IF NOT EXISTS idx_steps_sequence ON nurturing_sequence_steps(sequence_id, step_order);
CREATE INDEX IF NOT EXISTS idx_enrollments_sequence ON nurturing_enrollments(sequence_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_status ON nurturing_enrollments(status);
CREATE INDEX IF NOT EXISTS idx_enrollments_next ON nurturing_enrollments(next_step_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_enrollments_phone ON nurturing_enrollments(contact_phone);
CREATE INDEX IF NOT EXISTS idx_step_logs_enrollment ON nurturing_step_logs(enrollment_id);

-- Add has_nurturing to plans
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'plans' AND column_name = 'has_nurturing') THEN
        ALTER TABLE plans ADD COLUMN has_nurturing BOOLEAN DEFAULT false;
    END IF;
END $$;
`;

// Step 31: CTWA Analytics
const step31CTWAAnalytics = `
-- CTWA Campaigns
CREATE TABLE IF NOT EXISTS ctwa_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    platform VARCHAR(50) NOT NULL DEFAULT 'meta',
    campaign_id VARCHAR(255),
    ad_set_id VARCHAR(255),
    ad_id VARCHAR(255),
    utm_source VARCHAR(255),
    utm_medium VARCHAR(255),
    utm_campaign VARCHAR(255),
    utm_content VARCHAR(255),
    utm_term VARCHAR(255),
    tracking_code VARCHAR(50),
    total_spend DECIMAL(12,2) DEFAULT 0,
    currency VARCHAR(10) DEFAULT 'BRL',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CTWA Leads
CREATE TABLE IF NOT EXISTS ctwa_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    campaign_id UUID REFERENCES ctwa_campaigns(id) ON DELETE SET NULL,
    phone VARCHAR(50) NOT NULL,
    contact_name VARCHAR(255),
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    deal_id UUID,
    source_platform VARCHAR(50),
    referrer_url TEXT,
    landing_page TEXT,
    utm_source VARCHAR(255),
    utm_medium VARCHAR(255),
    utm_campaign VARCHAR(255),
    utm_content VARCHAR(255),
    utm_term VARCHAR(255),
    tracking_code VARCHAR(50),
    entry_message TEXT,
    status VARCHAR(30) DEFAULT 'new',
    converted_at TIMESTAMP WITH TIME ZONE,
    conversion_value DECIMAL(12,2),
    first_response_at TIMESTAMP WITH TIME ZONE,
    response_time_seconds INTEGER,
    assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CTWA Events
CREATE TABLE IF NOT EXISTS ctwa_lead_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES ctwa_leads(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    event_data JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ctwa_campaigns_org ON ctwa_campaigns(organization_id);
CREATE INDEX IF NOT EXISTS idx_ctwa_campaigns_tracking ON ctwa_campaigns(tracking_code);
CREATE INDEX IF NOT EXISTS idx_ctwa_leads_org ON ctwa_leads(organization_id);
CREATE INDEX IF NOT EXISTS idx_ctwa_leads_campaign ON ctwa_leads(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ctwa_leads_phone ON ctwa_leads(phone);
CREATE INDEX IF NOT EXISTS idx_ctwa_leads_status ON ctwa_leads(status);
CREATE INDEX IF NOT EXISTS idx_ctwa_leads_created ON ctwa_leads(created_at);
CREATE INDEX IF NOT EXISTS idx_ctwa_events_lead ON ctwa_lead_events(lead_id);
`;

// ============================================
// STEP 32: GROUP SECRETARY (AI Secretary for Groups)
// ============================================
const step32GroupSecretary = `
-- Group Secretary Configuration
CREATE TABLE IF NOT EXISTS group_secretary_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    is_active BOOLEAN DEFAULT true,
    connection_ids UUID[] DEFAULT NULL,
    group_jids TEXT[] DEFAULT NULL,
    ai_provider VARCHAR(20),
    ai_model VARCHAR(100),
    ai_api_key TEXT,
    create_crm_task BOOLEAN DEFAULT true,
    show_popup_alert BOOLEAN DEFAULT true,
    min_confidence DECIMAL(3,2) DEFAULT 0.6,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id)
);

-- Group Secretary Member Aliases
CREATE TABLE IF NOT EXISTS group_secretary_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    aliases TEXT[] DEFAULT '{}',
    role_description TEXT,
    departments TEXT[] DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, user_id)
);

-- Group Secretary Detection Logs
CREATE TABLE IF NOT EXISTS group_secretary_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
    message_content TEXT,
    sender_name TEXT,
    detected_request TEXT,
    matched_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    matched_user_name TEXT,
    confidence DECIMAL(3,2),
    crm_task_id UUID REFERENCES crm_tasks(id) ON DELETE SET NULL,
    alert_id UUID REFERENCES user_alerts(id) ON DELETE SET NULL,
    ai_provider VARCHAR(20),
    ai_model VARCHAR(50),
    processing_time_ms INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_secretary_config_org ON group_secretary_config(organization_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_members_org ON group_secretary_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_members_user ON group_secretary_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_logs_org ON group_secretary_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_logs_conv ON group_secretary_logs(conversation_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_logs_matched ON group_secretary_logs(matched_user_id);
CREATE INDEX IF NOT EXISTS idx_group_secretary_logs_created ON group_secretary_logs(created_at);

-- Add new columns for member/external notifications and advanced features
DO $$ BEGIN
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS notify_external_enabled BOOLEAN DEFAULT false;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS notify_external_phone VARCHAR(50);
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS notify_members_whatsapp BOOLEAN DEFAULT false;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS default_connection_id UUID;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS followup_enabled BOOLEAN DEFAULT false;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS followup_hours INTEGER DEFAULT 4;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS daily_digest_enabled BOOLEAN DEFAULT false;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS daily_digest_hour INTEGER DEFAULT 8;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS auto_reply_enabled BOOLEAN DEFAULT false;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS auto_reply_message TEXT;
    ALTER TABLE group_secretary_config ADD COLUMN IF NOT EXISTS excluded_senders TEXT[] DEFAULT '{}';
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Add new columns to logs for priority, sentiment, deadline
DO $$ BEGIN
    ALTER TABLE group_secretary_logs ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'normal';
    ALTER TABLE group_secretary_logs ADD COLUMN IF NOT EXISTS deadline TIMESTAMP WITH TIME ZONE;
    ALTER TABLE group_secretary_logs ADD COLUMN IF NOT EXISTS sentiment VARCHAR(20) DEFAULT 'neutral';
    ALTER TABLE group_secretary_logs ADD COLUMN IF NOT EXISTS matched_users_count INTEGER DEFAULT 1;
EXCEPTION WHEN duplicate_column THEN null; END $$;

-- Add source and followup columns to crm_tasks
DO $$ BEGIN
    ALTER TABLE crm_tasks ADD COLUMN IF NOT EXISTS source VARCHAR(50);
    ALTER TABLE crm_tasks ADD COLUMN IF NOT EXISTS followup_sent_at TIMESTAMP WITH TIME ZONE;
EXCEPTION WHEN duplicate_column THEN null; END $$;

CREATE INDEX IF NOT EXISTS idx_crm_tasks_source ON crm_tasks(source);

-- Meeting Minutes (Atas de Reunião)
CREATE TABLE IF NOT EXISTS group_secretary_meeting_minutes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    group_name TEXT,
    title TEXT NOT NULL,
    summary TEXT,
    decisions JSONB DEFAULT '[]',
    action_items JSONB DEFAULT '[]',
    participants TEXT[] DEFAULT '{}',
    message_count INTEGER DEFAULT 0,
    period_start TIMESTAMP WITH TIME ZONE,
    period_end TIMESTAMP WITH TIME ZONE,
    ai_provider VARCHAR(20),
    ai_model VARCHAR(100),
    generated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_minutes_org ON group_secretary_meeting_minutes(organization_id);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_conv ON group_secretary_meeting_minutes(conversation_id);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_created ON group_secretary_meeting_minutes(created_at);
`;

// Step 33: Ghost Audit Logs
const step33GhostAudit = `
CREATE TABLE IF NOT EXISTS ghost_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    days_analyzed INTEGER NOT NULL,
    conversations_analyzed INTEGER DEFAULT 0,
    insights_count INTEGER DEFAULT 0,
    categories_summary JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ghost_audit_org ON ghost_audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_ghost_audit_created ON ghost_audit_logs(created_at);
`;

// Step 34: Ghost Saved Analyses
const step34GhostSavedAnalyses = `
CREATE TABLE IF NOT EXISTS ghost_saved_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    label VARCHAR(500) NOT NULL,
    data JSONB NOT NULL,
    days INTEGER NOT NULL DEFAULT 7,
    connection_id UUID,
    connection_name VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ghost_saved_org ON ghost_saved_analyses(organization_id);
CREATE INDEX IF NOT EXISTS idx_ghost_saved_created ON ghost_saved_analyses(created_at);
`;

// Step 35: Group Funnels (link groups to specific funnels)
const step35GroupFunnels = `
CREATE TABLE IF NOT EXISTS crm_group_funnels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID REFERENCES crm_user_groups(id) ON DELETE CASCADE NOT NULL,
    funnel_id UUID REFERENCES crm_funnels(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(group_id, funnel_id)
);

CREATE INDEX IF NOT EXISTS idx_crm_group_funnels_group ON crm_group_funnels(group_id);
CREATE INDEX IF NOT EXISTS idx_crm_group_funnels_funnel ON crm_group_funnels(funnel_id);
`;

// Step 36: Projects Module
const step36Projects = `
CREATE TABLE IF NOT EXISTS project_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    name VARCHAR(100) NOT NULL,
    position INTEGER DEFAULT 0,
    color VARCHAR(50) DEFAULT '#6366f1',
    is_final BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_stages_org ON project_stages(organization_id);

CREATE TABLE IF NOT EXISTS project_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_templates_org ON project_templates(organization_id);

CREATE TABLE IF NOT EXISTS project_template_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID REFERENCES project_templates(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    position INTEGER DEFAULT 0,
    duration_days INTEGER DEFAULT 1,
    depends_on_position INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_template_tasks_tpl ON project_template_tasks(template_id);

CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    deal_id UUID,
    stage_id UUID REFERENCES project_stages(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    priority VARCHAR(20) DEFAULT 'medium',
    due_date TIMESTAMP WITH TIME ZONE,
    position INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_org ON projects(organization_id);
CREATE INDEX IF NOT EXISTS idx_projects_deal ON projects(deal_id);
CREATE INDEX IF NOT EXISTS idx_projects_stage ON projects(stage_id);

CREATE TABLE IF NOT EXISTS project_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255),
    url TEXT NOT NULL,
    mimetype VARCHAR(100),
    size INTEGER,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_attachments_proj ON project_attachments(project_id);

CREATE TABLE IF NOT EXISTS project_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    parent_id UUID REFERENCES project_notes(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_notes_proj ON project_notes(project_id);

CREATE TABLE IF NOT EXISTS project_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    position INTEGER DEFAULT 0,
    start_date TIMESTAMP WITH TIME ZONE,
    end_date TIMESTAMP WITH TIME ZONE,
    duration_days INTEGER DEFAULT 1,
    depends_on UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_tasks_proj ON project_tasks(project_id);

CREATE TABLE IF NOT EXISTS project_note_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    project_id UUID NOT NULL,
    note_id UUID NOT NULL,
    project_title TEXT,
    sender_name TEXT,
    content_preview TEXT,
    read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_note_notifs_user ON project_note_notifications(user_id, read);
`;

// Step 37: User Permissions
const step37Permissions = `
CREATE TABLE IF NOT EXISTS user_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  can_view_chat BOOLEAN DEFAULT true,
  can_view_chatbots BOOLEAN DEFAULT false,
  can_view_flows BOOLEAN DEFAULT false,
  can_view_departments BOOLEAN DEFAULT false,
  can_view_schedules BOOLEAN DEFAULT false,
  can_view_tags BOOLEAN DEFAULT true,
  can_view_contacts BOOLEAN DEFAULT true,
  can_view_ai_secretary BOOLEAN DEFAULT false,
  can_view_ai_agents BOOLEAN DEFAULT false,
  can_view_crm BOOLEAN DEFAULT true,
  can_view_prospects BOOLEAN DEFAULT true,
  can_view_companies BOOLEAN DEFAULT false,
  can_view_map BOOLEAN DEFAULT false,
  can_view_calendar BOOLEAN DEFAULT true,
  can_view_tasks BOOLEAN DEFAULT true,
  can_view_reports BOOLEAN DEFAULT false,
  can_view_revenue_intel BOOLEAN DEFAULT false,
  can_view_ghost BOOLEAN DEFAULT false,
  can_view_crm_settings BOOLEAN DEFAULT false,
  can_view_projects BOOLEAN DEFAULT false,
  can_view_campaigns BOOLEAN DEFAULT false,
  can_view_sequences BOOLEAN DEFAULT false,
  can_view_external_flows BOOLEAN DEFAULT false,
  can_view_webhooks BOOLEAN DEFAULT false,
  can_view_ctwa BOOLEAN DEFAULT false,
  can_view_billing BOOLEAN DEFAULT false,
  can_view_connections BOOLEAN DEFAULT false,
  can_view_organizations BOOLEAN DEFAULT false,
  can_view_settings BOOLEAN DEFAULT true,
  can_view_internal_chat BOOLEAN DEFAULT true,
  can_view_lead_gleego BOOLEAN DEFAULT false,
  can_view_homologation BOOLEAN DEFAULT false,
  can_view_captador BOOLEAN DEFAULT false,
  can_view_licitacao BOOLEAN DEFAULT false,
  can_view_logistics BOOLEAN DEFAULT false,
  can_edit_logistics BOOLEAN DEFAULT false,
  can_delete_logistics BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_org ON user_permissions(organization_id);

-- Add missing columns for existing installations
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_internal_chat BOOLEAN DEFAULT true;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_lead_gleego BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_homologation BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_deals BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_projects BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_tasks BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_homologation BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_captador BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_licitacao BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_licitacao BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_online_quotes BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_manage_online_quotes BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_edit_price_lists BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

`;

// Step 38: Permission Templates
const step38PermissionTemplates = `
CREATE TABLE IF NOT EXISTS permission_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  icon VARCHAR(50) DEFAULT 'Users',
  permissions JSONB NOT NULL DEFAULT '{}',
  is_default BOOLEAN DEFAULT false,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE
);

-- Handled by resilient script logic below or manual migration.
NULL;



CREATE INDEX IF NOT EXISTS idx_permission_templates_sort ON permission_templates(sort_order);

-- Insert default templates if table is empty
INSERT INTO permission_templates (name, description, icon, permissions, is_default, sort_order)
SELECT 'Vendedor', 'Chat, CRM básico, contatos e tarefas', 'UserCheck',
  '{"can_view_chat":true,"can_view_chatbots":false,"can_view_flows":false,"can_view_departments":false,"can_view_schedules":true,"can_view_tags":true,"can_view_contacts":true,"can_view_ai_secretary":false,"can_view_ai_agents":false,"can_view_crm":true,"can_view_prospects":true,"can_view_companies":true,"can_view_map":true,"can_view_calendar":true,"can_view_tasks":true,"can_view_reports":false,"can_view_revenue_intel":false,"can_view_ghost":false,"can_view_crm_settings":false,"can_view_projects":false,"can_view_campaigns":false,"can_view_sequences":false,"can_view_external_flows":false,"can_view_webhooks":false,"can_view_ctwa":false,"can_view_billing":false,"can_view_connections":false,"can_view_organizations":false,"can_view_settings":true}'::jsonb,
  true, 1
WHERE NOT EXISTS (SELECT 1 FROM permission_templates LIMIT 1);

INSERT INTO permission_templates (name, description, icon, permissions, is_default, sort_order)
SELECT 'Gerente', 'Tudo do vendedor + relatórios, projetos e departamentos', 'Briefcase',
  '{"can_view_chat":true,"can_view_chatbots":true,"can_view_flows":true,"can_view_departments":true,"can_view_schedules":true,"can_view_tags":true,"can_view_contacts":true,"can_view_ai_secretary":false,"can_view_ai_agents":true,"can_view_crm":true,"can_view_prospects":true,"can_view_companies":true,"can_view_map":true,"can_view_calendar":true,"can_view_tasks":true,"can_view_reports":true,"can_view_revenue_intel":true,"can_view_ghost":false,"can_view_crm_settings":true,"can_view_projects":true,"can_view_campaigns":true,"can_view_sequences":true,"can_view_external_flows":true,"can_view_webhooks":true,"can_view_ctwa":true,"can_view_billing":false,"can_view_connections":false,"can_view_organizations":false,"can_view_settings":true}'::jsonb,
  true, 2
WHERE (SELECT COUNT(*) FROM permission_templates) < 2;

INSERT INTO permission_templates (name, description, icon, permissions, is_default, sort_order)
SELECT 'Administrador', 'Acesso total a todos os módulos', 'Crown',
  '{"can_view_chat":true,"can_view_chatbots":true,"can_view_flows":true,"can_view_departments":true,"can_view_schedules":true,"can_view_tags":true,"can_view_contacts":true,"can_view_ai_secretary":true,"can_view_ai_agents":true,"can_view_crm":true,"can_view_prospects":true,"can_view_companies":true,"can_view_map":true,"can_view_calendar":true,"can_view_tasks":true,"can_view_reports":true,"can_view_revenue_intel":true,"can_view_ghost":true,"can_view_crm_settings":true,"can_view_projects":true,"can_view_campaigns":true,"can_view_sequences":true,"can_view_external_flows":true,"can_view_webhooks":true,"can_view_ctwa":true,"can_view_billing":true,"can_view_connections":true,"can_view_organizations":true,"can_view_settings":true}'::jsonb,
  true, 3
WHERE (SELECT COUNT(*) FROM permission_templates) < 3;
`;

// Step 39: Representatives Module
const step39Representatives = `
CREATE TABLE IF NOT EXISTS crm_representatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(50),
  cpf_cnpj VARCHAR(20),
  city VARCHAR(100),
  state VARCHAR(2),
  address TEXT,
  zip_code VARCHAR(10),
  commission_percent NUMERIC(5,2) DEFAULT 0,
  notes TEXT,
  is_active BOOLEAN DEFAULT true,
  linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_representatives_org ON crm_representatives(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_representatives_user ON crm_representatives(linked_user_id);

-- Add representative_id to deals
DO $$ BEGIN
  ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS representative_id UUID REFERENCES crm_representatives(id) ON DELETE SET NULL;
EXCEPTION WHEN others THEN null; END $$;

CREATE INDEX IF NOT EXISTS idx_crm_deals_representative ON crm_deals(representative_id);

-- New: tipo (parceiro/representante/indicador) e segmentos (lista de IDs)
DO $$ BEGIN
  ALTER TABLE crm_representatives ADD COLUMN IF NOT EXISTS indicator_type VARCHAR(20) DEFAULT 'representante';
  ALTER TABLE crm_representatives ADD COLUMN IF NOT EXISTS segment_ids JSONB DEFAULT '[]'::jsonb;
EXCEPTION WHEN others THEN null; END $$;

UPDATE crm_representatives SET indicator_type = 'representante' WHERE indicator_type IS NULL;

-- Pessoa física (pf) x jurídica (pj) e hierarquia empresa -> representantes
-- A empresa de representação (pj) recebe a comissão e agrupa os representantes (pf) vinculados.
DO $$ BEGIN
  ALTER TABLE crm_representatives ADD COLUMN IF NOT EXISTS document_type VARCHAR(2);
  ALTER TABLE crm_representatives ADD COLUMN IF NOT EXISTS trade_name VARCHAR(255);
  ALTER TABLE crm_representatives ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES crm_representatives(id) ON DELETE SET NULL;
EXCEPTION WHEN others THEN null; END $$;

CREATE INDEX IF NOT EXISTS idx_crm_representatives_parent ON crm_representatives(parent_id);

-- Áreas de atuação (N por indicador, com raio em km)
CREATE TABLE IF NOT EXISTS crm_indicator_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  representative_id UUID NOT NULL REFERENCES crm_representatives(id) ON DELETE CASCADE,
  city VARCHAR(150),
  state VARCHAR(2),
  lat NUMERIC(10,6),
  lng NUMERIC(10,6),
  radius_km INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_indicator_areas_rep ON crm_indicator_areas(representative_id);

-- Segmentos gerenciados pela organização
CREATE TABLE IF NOT EXISTS crm_indicator_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  color VARCHAR(20) DEFAULT '#a855f7',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_crm_indicator_segments_org ON crm_indicator_segments(organization_id);
`;

// ============================================
// STEP 40: MEETINGS MODULE
// ============================================
const step40Meetings = `
CREATE TABLE IF NOT EXISTS meetings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    meeting_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    location VARCHAR(255),
    status VARCHAR(20) DEFAULT 'scheduled',
    deal_id UUID,
    project_id UUID,
    minutes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meetings_org ON meetings(organization_id);
CREATE INDEX IF NOT EXISTS idx_meetings_date ON meetings(meeting_date);
CREATE INDEX IF NOT EXISTS idx_meetings_deal ON meetings(deal_id);
CREATE INDEX IF NOT EXISTS idx_meetings_project ON meetings(project_id);
CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);

CREATE TABLE IF NOT EXISTS meeting_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    status VARCHAR(20) DEFAULT 'confirmed',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(meeting_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting ON meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_user ON meeting_participants(user_id);

CREATE TABLE IF NOT EXISTS meeting_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255),
    url TEXT NOT NULL,
    mimetype VARCHAR(100),
    size INTEGER,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meeting_attachments_meeting ON meeting_attachments(meeting_id);

CREATE TABLE IF NOT EXISTS meeting_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(20) DEFAULT 'pending',
    due_date TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meeting_tasks_meeting ON meeting_tasks(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_tasks_assigned ON meeting_tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_meeting_tasks_status ON meeting_tasks(status);
`;

// ============================================
// STEP 41: SCHEDULE BLOCKS
// ============================================
const step41ScheduleBlocks = `
CREATE TABLE IF NOT EXISTS schedule_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(255) NOT NULL,
    reason VARCHAR(50) DEFAULT 'other',
    block_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    all_day BOOLEAN DEFAULT FALSE,
    recurrent BOOLEAN DEFAULT FALSE,
    recurrence_pattern VARCHAR(20),
    recurrence_days JSONB,
    recurrence_end DATE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_schedule_blocks_org ON schedule_blocks(organization_id);
CREATE INDEX IF NOT EXISTS idx_schedule_blocks_user ON schedule_blocks(user_id);
CREATE INDEX IF NOT EXISTS idx_schedule_blocks_date ON schedule_blocks(block_date);
CREATE INDEX IF NOT EXISTS idx_schedule_blocks_recurrent ON schedule_blocks(recurrent);

-- Add recurrence columns to existing tables
DO $$ BEGIN
    ALTER TABLE schedule_blocks ADD COLUMN IF NOT EXISTS recurrence_pattern VARCHAR(20);
    ALTER TABLE schedule_blocks ADD COLUMN IF NOT EXISTS recurrence_days JSONB;
    ALTER TABLE schedule_blocks ADD COLUMN IF NOT EXISTS recurrence_end DATE;
EXCEPTION WHEN duplicate_column THEN null; END $$;
`;

// ============================================
// STEP 42: INTERNAL CHAT (depends on organizations, departments, users)
// ============================================
const step42InternalChat = `
-- Internal communication channels
CREATE TABLE IF NOT EXISTS internal_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_archived BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_channels_org ON internal_channels(organization_id);
CREATE INDEX IF NOT EXISTS idx_internal_channels_dept ON internal_channels(department_id);

-- Channel members
CREATE TABLE IF NOT EXISTS internal_channel_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES internal_channels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(channel_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_internal_channel_members_channel ON internal_channel_members(channel_id);
CREATE INDEX IF NOT EXISTS idx_internal_channel_members_user ON internal_channel_members(user_id);

-- Topic status enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'internal_topic_status') THEN
    CREATE TYPE internal_topic_status AS ENUM ('open', 'in_progress', 'closed');
  END IF;
END $$;

-- Topics (threads) inside a channel
CREATE TABLE IF NOT EXISTS internal_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES internal_channels(id) ON DELETE CASCADE,
  title VARCHAR(500) NOT NULL,
  status internal_topic_status DEFAULT 'open',
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  closed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_topics_channel ON internal_topics(channel_id);
CREATE INDEX IF NOT EXISTS idx_internal_topics_status ON internal_topics(status);

-- Messages in topics
CREATE TABLE IF NOT EXISTS internal_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES internal_topics(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  mentions UUID[] DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_messages_topic ON internal_messages(topic_id);
CREATE INDEX IF NOT EXISTS idx_internal_messages_sender ON internal_messages(sender_id);

-- Message attachments
CREATE TABLE IF NOT EXISTS internal_message_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES internal_messages(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name VARCHAR(500) NOT NULL,
  file_size INTEGER,
  file_type VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_attachments_message ON internal_message_attachments(message_id);

-- Unread mentions (notification badges)
CREATE TABLE IF NOT EXISTS internal_mentions_unread (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES internal_messages(id) ON DELETE CASCADE,
  topic_id UUID NOT NULL REFERENCES internal_topics(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES internal_channels(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_internal_mentions_user ON internal_mentions_unread(user_id);

-- Topic members (access control per topic)
CREATE TABLE IF NOT EXISTS internal_topic_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES internal_topics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(topic_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_internal_topic_members_topic ON internal_topic_members(topic_id);
CREATE INDEX IF NOT EXISTS idx_internal_topic_members_user ON internal_topic_members(user_id);

-- Topic links (vincular tarefas, reuniões, projetos, negociações)
CREATE TABLE IF NOT EXISTS internal_topic_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES internal_topics(id) ON DELETE CASCADE,
  link_type VARCHAR(50) NOT NULL,
  link_id UUID NOT NULL,
  link_title VARCHAR(500),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(topic_id, link_type, link_id)
);
CREATE INDEX IF NOT EXISTS idx_internal_topic_links_topic ON internal_topic_links(topic_id);

-- Triggers for updated_at
CREATE OR REPLACE FUNCTION update_internal_channels_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_internal_channels_updated_at ON internal_channels;
CREATE TRIGGER trigger_internal_channels_updated_at
  BEFORE UPDATE ON internal_channels FOR EACH ROW
  EXECUTE FUNCTION update_internal_channels_updated_at();

CREATE OR REPLACE FUNCTION update_internal_topics_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_internal_topics_updated_at ON internal_topics;
CREATE TRIGGER trigger_internal_topics_updated_at
  BEFORE UPDATE ON internal_topics FOR EACH ROW
  EXECUTE FUNCTION update_internal_topics_updated_at();
`;

// Migration steps in order of execution
// ============================================
// STEP 43: DEFAULT PERMISSION TEMPLATES (seed)
// ============================================
const step43DefaultTemplates = `
-- Seed default permission templates if none exist
INSERT INTO permission_templates (name, description, icon, permissions, sort_order, is_default)
SELECT 'Vendedor', 'Acesso padrão de vendedor com CRM e Chat', 'Users', 
  '{"can_view_chat":true,"can_view_crm":true,"can_view_prospects":true,"can_view_calendar":true,"can_view_tasks":true,"can_view_contacts":true,"can_view_schedules":true,"can_view_tags":true,"can_view_settings":true,"can_view_internal_chat":true,"can_view_chatbots":false,"can_view_flows":false,"can_view_departments":false,"can_view_ai_secretary":false,"can_view_ai_agents":false,"can_view_companies":false,"can_view_map":false,"can_view_reports":false,"can_view_revenue_intel":false,"can_view_ghost":false,"can_view_crm_settings":false,"can_view_projects":false,"can_view_campaigns":false,"can_view_sequences":false,"can_view_external_flows":false,"can_view_webhooks":false,"can_view_ctwa":false,"can_view_billing":false,"can_view_connections":false,"can_view_organizations":false}'::jsonb,
  1, true
WHERE NOT EXISTS (SELECT 1 FROM permission_templates WHERE name = 'Vendedor' AND is_default = true);

INSERT INTO permission_templates (name, description, icon, permissions, sort_order, is_default)
SELECT 'Gerente', 'Gerente com visão de equipe e relatórios', 'Briefcase',
  '{"can_view_chat":true,"can_view_crm":true,"can_view_prospects":true,"can_view_companies":true,"can_view_map":true,"can_view_calendar":true,"can_view_tasks":true,"can_view_reports":true,"can_view_contacts":true,"can_view_schedules":true,"can_view_tags":true,"can_view_settings":true,"can_view_internal_chat":true,"can_view_projects":true,"can_view_chatbots":false,"can_view_flows":false,"can_view_departments":false,"can_view_ai_secretary":false,"can_view_ai_agents":false,"can_view_revenue_intel":false,"can_view_ghost":false,"can_view_crm_settings":false,"can_view_campaigns":false,"can_view_sequences":false,"can_view_external_flows":false,"can_view_webhooks":false,"can_view_ctwa":false,"can_view_billing":false,"can_view_connections":false,"can_view_organizations":false}'::jsonb,
  2, true
WHERE NOT EXISTS (SELECT 1 FROM permission_templates WHERE name = 'Gerente' AND is_default = true);

INSERT INTO permission_templates (name, description, icon, permissions, sort_order, is_default)
SELECT 'Projetista', 'Acesso focado em Projetos e tarefas', 'Eye',
  '{"can_view_chat":true,"can_view_projects":true,"can_view_tasks":true,"can_view_calendar":true,"can_view_contacts":true,"can_view_settings":true,"can_view_internal_chat":true,"can_view_crm":false,"can_view_prospects":false,"can_view_companies":false,"can_view_map":false,"can_view_reports":false,"can_view_revenue_intel":false,"can_view_ghost":false,"can_view_crm_settings":false,"can_view_chatbots":false,"can_view_flows":false,"can_view_departments":false,"can_view_ai_secretary":false,"can_view_ai_agents":false,"can_view_schedules":false,"can_view_tags":false,"can_view_campaigns":false,"can_view_sequences":false,"can_view_external_flows":false,"can_view_webhooks":false,"can_view_ctwa":false,"can_view_billing":false,"can_view_connections":false,"can_view_organizations":false}'::jsonb,
  3, true
WHERE NOT EXISTS (SELECT 1 FROM permission_templates WHERE name = 'Projetista' AND is_default = true);

INSERT INTO permission_templates (name, description, icon, permissions, sort_order, is_default)
SELECT 'Faturamento', 'Acesso ao módulo de cobrança e financeiro', 'Shield',
  '{"can_view_billing":true,"can_view_chat":true,"can_view_contacts":true,"can_view_settings":true,"can_view_internal_chat":true,"can_view_crm":false,"can_view_prospects":false,"can_view_companies":false,"can_view_map":false,"can_view_calendar":false,"can_view_tasks":false,"can_view_reports":false,"can_view_revenue_intel":false,"can_view_ghost":false,"can_view_crm_settings":false,"can_view_projects":false,"can_view_chatbots":false,"can_view_flows":false,"can_view_departments":false,"can_view_ai_secretary":false,"can_view_ai_agents":false,"can_view_schedules":false,"can_view_tags":false,"can_view_campaigns":false,"can_view_sequences":false,"can_view_external_flows":false,"can_view_webhooks":false,"can_view_ctwa":false,"can_view_connections":false,"can_view_organizations":false}'::jsonb,
  4, true
WHERE NOT EXISTS (SELECT 1 FROM permission_templates WHERE name = 'Faturamento' AND is_default = true);
`;

// ============================================
// STEP 44: SALES POSITIONS (Posições de Vendas)
// ============================================
const step44SalesPositions = `
CREATE TABLE IF NOT EXISTS crm_sales_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(100) NOT NULL,
  current_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id, name)
);

-- Indicator History
CREATE TABLE IF NOT EXISTS crm_indicator_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id UUID NOT NULL REFERENCES crm_representatives(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(255),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_indicator_history_rep ON crm_indicator_history(indicator_id);

CREATE INDEX IF NOT EXISTS idx_crm_sales_positions_org ON crm_sales_positions(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_sales_positions_user ON crm_sales_positions(current_user_id);

-- Add sales_position_id to companies
DO $$ BEGIN
  ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS sales_position_id UUID REFERENCES crm_sales_positions(id) ON DELETE SET NULL;
EXCEPTION WHEN others THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS idx_crm_companies_sales_position ON crm_companies(sales_position_id);
`;

// ============================================
// STEP 45: HOMOLOGATION MODULE
// ============================================
const step45Homologation = `
CREATE TABLE IF NOT EXISTS homologation_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS homologation_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID REFERENCES homologation_boards(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  color VARCHAR(20) DEFAULT '#6366f1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_final BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS homologation_companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID REFERENCES homologation_boards(id) ON DELETE CASCADE NOT NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  stage_id UUID REFERENCES homologation_stages(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  cnpj VARCHAR(20),
  contact_name VARCHAR(255),
  contact_email VARCHAR(255),
  contact_phone VARCHAR(50),
  notes TEXT,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMP WITH TIME ZONE,
  sort_order INTEGER DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add address columns if not exists
DO $$ BEGIN
  ALTER TABLE homologation_companies ADD COLUMN IF NOT EXISTS address TEXT;
  ALTER TABLE homologation_companies ADD COLUMN IF NOT EXISTS city VARCHAR(255);
  ALTER TABLE homologation_companies ADD COLUMN IF NOT EXISTS state VARCHAR(2);
  ALTER TABLE homologation_companies ADD COLUMN IF NOT EXISTS zip_code VARCHAR(10);
EXCEPTION WHEN others THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS homologation_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES homologation_companies(id) ON DELETE CASCADE NOT NULL,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  status VARCHAR(20) DEFAULT 'pending',
  priority VARCHAR(20) DEFAULT 'medium',
  due_date TIMESTAMP WITH TIME ZONE,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMP WITH TIME ZONE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS homologation_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES homologation_companies(id) ON DELETE CASCADE NOT NULL,
  meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(company_id, meeting_id)
);

CREATE TABLE IF NOT EXISTS homologation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES homologation_companies(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(255),
  action VARCHAR(50) NOT NULL,
  details TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_homologation_boards_org ON homologation_boards(organization_id);
CREATE INDEX IF NOT EXISTS idx_homologation_stages_board ON homologation_stages(board_id);
CREATE INDEX IF NOT EXISTS idx_homologation_companies_board ON homologation_companies(board_id);
CREATE INDEX IF NOT EXISTS idx_homologation_companies_stage ON homologation_companies(stage_id);
CREATE INDEX IF NOT EXISTS idx_homologation_tasks_company ON homologation_tasks(company_id);
CREATE INDEX IF NOT EXISTS idx_homologation_meetings_company ON homologation_meetings(company_id);
CREATE INDEX IF NOT EXISTS idx_homologation_history_company ON homologation_history(company_id);

-- Documentos anexados a empresas de homologação
CREATE TABLE IF NOT EXISTS homologation_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES homologation_companies(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  url TEXT NOT NULL,
  mimetype VARCHAR(100),
  size INTEGER,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_homologation_documents_company ON homologation_documents(company_id);

-- Notas de informação
CREATE TABLE IF NOT EXISTS homologation_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES homologation_companies(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_homologation_notes_company ON homologation_notes(company_id);

-- Plan column
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_homologation BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Plan column for tasks
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_tasks BOOLEAN DEFAULT true;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Add tasks to organizations modules_enabled
UPDATE organizations 
SET modules_enabled = modules_enabled || '{"tasks": true}'::jsonb
WHERE modules_enabled IS NOT NULL 
  AND NOT (modules_enabled ? 'tasks');
`;

const step46TaskBoards = `
CREATE TABLE IF NOT EXISTS task_boards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    color VARCHAR(20) DEFAULT '#6366f1',
    is_global BOOLEAN DEFAULT false,
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_board_columns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id UUID REFERENCES task_boards(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(20) DEFAULT '#6366f1',
    position INTEGER NOT NULL DEFAULT 0,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    board_id UUID REFERENCES task_boards(id) ON DELETE CASCADE NOT NULL,
    column_id UUID REFERENCES task_board_columns(id) ON DELETE SET NULL,
    position INTEGER NOT NULL DEFAULT 0,
    title VARCHAR(500) NOT NULL,
    description TEXT,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    priority VARCHAR(20) DEFAULT 'medium',
    due_date TIMESTAMP WITH TIME ZONE,
    tags TEXT[] DEFAULT '{}',
    color VARCHAR(20),
    cover_image TEXT,
    deal_id UUID,
    company_id UUID,
    contact_id UUID,
    is_archived BOOLEAN DEFAULT false,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_card_checklists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id UUID REFERENCES task_cards(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(255) DEFAULT 'Checklist',
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_card_checklist_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    checklist_id UUID REFERENCES task_card_checklists(id) ON DELETE CASCADE NOT NULL,
    text TEXT NOT NULL,
    is_checked BOOLEAN DEFAULT false,
    position INTEGER NOT NULL DEFAULT 0,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    due_date TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_checklist_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_checklist_template_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID REFERENCES task_checklist_templates(id) ON DELETE CASCADE NOT NULL,
    text TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS task_card_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id UUID REFERENCES task_cards(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_name VARCHAR(255),
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS task_card_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id UUID REFERENCES task_cards(id) ON DELETE CASCADE NOT NULL,
    file_name VARCHAR(500) NOT NULL,
    file_url TEXT NOT NULL,
    file_type VARCHAR(100),
    file_size BIGINT,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_task_boards_org ON task_boards(organization_id);
CREATE INDEX IF NOT EXISTS idx_task_board_columns_board ON task_board_columns(board_id);
CREATE INDEX IF NOT EXISTS idx_task_cards_board ON task_cards(board_id);
CREATE INDEX IF NOT EXISTS idx_task_cards_column ON task_cards(column_id);
CREATE INDEX IF NOT EXISTS idx_task_cards_assigned ON task_cards(assigned_to);
CREATE INDEX IF NOT EXISTS idx_task_card_checklists_card ON task_card_checklists(card_id);
CREATE INDEX IF NOT EXISTS idx_task_card_comments_card ON task_card_comments(card_id);
CREATE INDEX IF NOT EXISTS idx_task_card_attachments_card ON task_card_attachments(card_id);
`;

const step47TaskBoardEnhancements = `
DO $$ BEGIN
  ALTER TABLE task_cards ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'todo';
  ALTER TABLE task_cards ADD COLUMN IF NOT EXISTS notes TEXT;
  ALTER TABLE task_cards ADD COLUMN IF NOT EXISTS project_id UUID;
  ALTER TABLE task_card_checklist_items ADD COLUMN IF NOT EXISTS start_date TIMESTAMP WITH TIME ZONE;
EXCEPTION WHEN others THEN NULL;
END $$;
`;

const step49TaskCardType = `
DO $$ BEGIN
  ALTER TABLE task_cards ADD COLUMN IF NOT EXISTS type VARCHAR(50) DEFAULT 'task';
EXCEPTION WHEN others THEN NULL;
END $$;
`;

const step50ExternalVisits = `
CREATE TABLE IF NOT EXISTS crm_external_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE NOT NULL,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  visit_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  address TEXT,
  status VARCHAR(50) DEFAULT 'scheduled',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS crm_external_visit_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID REFERENCES crm_external_visits(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(visit_id, user_id)
);
CREATE TABLE IF NOT EXISTS crm_external_visit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID REFERENCES crm_external_visits(id) ON DELETE CASCADE NOT NULL,
  content TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS crm_external_visit_checklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID REFERENCES crm_external_visits(id) ON DELETE CASCADE NOT NULL,
  text VARCHAR(500) NOT NULL,
  is_checked BOOLEAN DEFAULT false,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS crm_external_visit_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID REFERENCES crm_external_visits(id) ON DELETE CASCADE NOT NULL,
  file_name VARCHAR(500) NOT NULL,
  file_url TEXT NOT NULL,
  file_type VARCHAR(100),
  file_size INTEGER,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ext_visits_deal ON crm_external_visits(deal_id);
CREATE INDEX IF NOT EXISTS idx_ext_visits_org ON crm_external_visits(organization_id);
CREATE INDEX IF NOT EXISTS idx_ext_visits_date ON crm_external_visits(visit_date);
CREATE INDEX IF NOT EXISTS idx_ext_visit_participants_visit ON crm_external_visit_participants(visit_id);
CREATE INDEX IF NOT EXISTS idx_ext_visit_participants_user ON crm_external_visit_participants(user_id);
`;

const step48LeadGleego = `
-- Plan column for Lead Gleego
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_lead_gleego BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Organization column for Lead Gleego API Key
DO $$ BEGIN
  ALTER TABLE organizations ADD COLUMN IF NOT EXISTS lead_gleego_api_key TEXT;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Add lead_gleego to organizations modules_enabled
UPDATE organizations 
SET modules_enabled = modules_enabled || '{"lead_gleego": false}'::jsonb
WHERE modules_enabled IS NOT NULL 
  AND NOT (modules_enabled ? 'lead_gleego');
`;

const step51ERPBilling = `
CREATE TABLE IF NOT EXISTS erp_billing_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_name VARCHAR(500),
  order_number VARCHAR(100),
  order_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  state VARCHAR(10),
  seller_name VARCHAR(255) NOT NULL,
  billing_date DATE NOT NULL,
  order_date DATE,
  channel VARCHAR(100),
  linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  import_batch_id UUID,
  imported_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_erp_billing_org ON erp_billing_records(organization_id);
CREATE INDEX IF NOT EXISTS idx_erp_billing_date ON erp_billing_records(billing_date);
CREATE INDEX IF NOT EXISTS idx_erp_billing_seller ON erp_billing_records(seller_name);
CREATE INDEX IF NOT EXISTS idx_erp_billing_user ON erp_billing_records(linked_user_id);
CREATE INDEX IF NOT EXISTS idx_erp_billing_batch ON erp_billing_records(import_batch_id);

CREATE TABLE IF NOT EXISTS erp_seller_user_mapping (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  seller_name VARCHAR(255) NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id, seller_name)
);
`;

const step53FieldCaptures = `
CREATE TABLE IF NOT EXISTS field_captures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  address TEXT,
  construction_stage VARCHAR(100),
  stage_notes TEXT,
  contact_name VARCHAR(255),
  contact_phone VARCHAR(50),
  contact_email VARCHAR(255),
  contact_role VARCHAR(100),
  company_name VARCHAR(255),
  company_cnpj VARCHAR(20),
  deal_id UUID REFERENCES crm_deals(id) ON DELETE SET NULL,
  status VARCHAR(50) DEFAULT 'new',
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_captures_org ON field_captures(organization_id);
CREATE INDEX IF NOT EXISTS idx_field_captures_user ON field_captures(created_by);

CREATE TABLE IF NOT EXISTS field_capture_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id UUID NOT NULL REFERENCES field_captures(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name VARCHAR(255),
  file_type VARCHAR(50),
  mime_type VARCHAR(100),
  file_size INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_capture_attachments_capture ON field_capture_attachments(capture_id);

CREATE TABLE IF NOT EXISTS field_capture_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id UUID NOT NULL REFERENCES field_captures(id) ON DELETE CASCADE,
  visited_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  construction_stage VARCHAR(100),
  notes TEXT,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_capture_visits_capture ON field_capture_visits(capture_id);

CREATE TABLE IF NOT EXISTS field_capture_visit_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID NOT NULL REFERENCES field_capture_visits(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name VARCHAR(255),
  file_type VARCHAR(50),
  mime_type VARCHAR(100),
  file_size INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fcva_visit ON field_capture_visit_attachments(visit_id);

CREATE OR REPLACE FUNCTION update_field_captures_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trigger_field_captures_updated_at ON field_captures;
CREATE TRIGGER trigger_field_captures_updated_at BEFORE UPDATE ON field_captures FOR EACH ROW EXECUTE FUNCTION update_field_captures_updated_at();

-- assigned_to column
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- return_date and return_notes columns
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS return_date DATE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE field_captures ADD COLUMN IF NOT EXISTS return_notes TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS captador_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE UNIQUE,
  auto_distribute BOOLEAN DEFAULT false,
  auto_create_task BOOLEAN DEFAULT true,
  notify_whatsapp BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Permission column
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_captador BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Plan column for Captador
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_captador BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Plan column for Licitacao
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_licitacao BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Add licitacao to organizations modules_enabled
UPDATE organizations
SET modules_enabled = modules_enabled || '{"licitacao": false}'::jsonb
WHERE modules_enabled IS NOT NULL
  AND NOT (modules_enabled ? 'licitacao');

-- ===================== LICITACAO TABLES =====================
CREATE TABLE IF NOT EXISTS licitacao_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacao_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID REFERENCES licitacao_boards(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  color VARCHAR(20) DEFAULT '#6366f1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_final BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID REFERENCES licitacao_boards(id) ON DELETE CASCADE NOT NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  stage_id UUID REFERENCES licitacao_stages(id) ON DELETE SET NULL,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  edital_number VARCHAR(100),
  edital_url TEXT,
  modality VARCHAR(100),
  opening_date TIMESTAMP WITH TIME ZONE,
  deadline_date TIMESTAMP WITH TIME ZONE,
  result_date TIMESTAMP WITH TIME ZONE,
  estimated_value NUMERIC(15,2) DEFAULT 0,
  entity_name VARCHAR(500),
  entity_cnpj VARCHAR(20),
  entity_contact VARCHAR(255),
  entity_phone VARCHAR(50),
  entity_email VARCHAR(255),
  status VARCHAR(30) DEFAULT 'open',
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  sort_order INTEGER DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add missing contact and CRM link columns to licitacoes
DO $$ BEGIN
  ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL;
EXCEPTION WHEN others THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS contact_name VARCHAR(255);
EXCEPTION WHEN others THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(50);
EXCEPTION WHEN others THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS deal_id UUID;
EXCEPTION WHEN others THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS licitacao_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  status VARCHAR(20) DEFAULT 'pending',
  priority VARCHAR(20) DEFAULT 'medium',
  due_date TIMESTAMP WITH TIME ZONE,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMP WITH TIME ZONE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacao_checklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  title VARCHAR(500) NOT NULL,
  is_checked BOOLEAN DEFAULT false,
  sort_order INTEGER DEFAULT 0,
  checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  checked_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacao_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  url TEXT NOT NULL,
  mimetype VARCHAR(100),
  size INTEGER,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacao_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  note_type VARCHAR(30) DEFAULT 'note',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licitacao_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(255),
  action VARCHAR(50) NOT NULL,
  details TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_licitacao_boards_org ON licitacao_boards(organization_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_stages_board ON licitacao_stages(board_id);
CREATE INDEX IF NOT EXISTS idx_licitacoes_board ON licitacoes(board_id);
CREATE INDEX IF NOT EXISTS idx_licitacoes_stage ON licitacoes(stage_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_tasks_licitacao ON licitacao_tasks(licitacao_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_checklist_licitacao ON licitacao_checklist(licitacao_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_documents_licitacao ON licitacao_documents(licitacao_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_notes_licitacao ON licitacao_notes(licitacao_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_history_licitacao ON licitacao_history(licitacao_id);
-- Contacts table for captures
CREATE TABLE IF NOT EXISTS field_capture_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id UUID NOT NULL REFERENCES field_captures(id) ON DELETE CASCADE,
  visit_id UUID REFERENCES field_capture_visits(id) ON DELETE SET NULL,
  contact_name VARCHAR(255),
  contact_phone VARCHAR(50),
  contact_email VARCHAR(255),
  contact_role VARCHAR(100),
  added_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fcc_capture ON field_capture_contacts(capture_id);
`;

const step54DocumentSignatures = `
CREATE TABLE IF NOT EXISTS doc_signature_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(500) NOT NULL,
    description TEXT,
    original_url TEXT NOT NULL,
    original_filename VARCHAR(500) NOT NULL,
    original_mimetype VARCHAR(200) DEFAULT 'application/pdf',
    signed_pdf_url TEXT,
    status VARCHAR(50) DEFAULT 'draft',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS doc_signature_signers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES doc_signature_documents(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    cpf VARCHAR(14),
    phone VARCHAR(20),
    role VARCHAR(100),
    sign_order INTEGER DEFAULT 1,
    status VARCHAR(50) DEFAULT 'pending',
    signed_at TIMESTAMP WITH TIME ZONE,
    signature_data TEXT,
    signature_ip VARCHAR(50),
    signature_user_agent TEXT,
    signature_geolocation TEXT,
    access_token UUID DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doc_signature_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES doc_signature_documents(id) ON DELETE CASCADE NOT NULL,
    signer_id UUID REFERENCES doc_signature_signers(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    ip_address VARCHAR(50),
    user_agent TEXT,
    geolocation TEXT,
    details JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doc_signature_placements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES doc_signature_documents(id) ON DELETE CASCADE NOT NULL,
    signer_id UUID REFERENCES doc_signature_signers(id) ON DELETE CASCADE NOT NULL,
    page_number INTEGER NOT NULL DEFAULT 1,
    x_position DECIMAL(10, 2) NOT NULL,
    y_position DECIMAL(10, 2) NOT NULL,
    width DECIMAL(10, 2) DEFAULT 200,
    height DECIMAL(10, 2) DEFAULT 80,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doc_sig_docs_org ON doc_signature_documents(org_id);
CREATE INDEX IF NOT EXISTS idx_doc_sig_signers_doc ON doc_signature_signers(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_sig_signers_token ON doc_signature_signers(access_token);
CREATE INDEX IF NOT EXISTS idx_doc_sig_audit_doc ON doc_signature_audit_log(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_sig_placements_doc ON doc_signature_placements(document_id);

-- Plan column for Document Signatures
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_document_signatures BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Permission column
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_document_signatures BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
`;

const step55CaptadorSegments = `

CREATE TABLE IF NOT EXISTS captador_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_captador_segments_org ON captador_segments(organization_id);

CREATE TABLE IF NOT EXISTS captador_distribution_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_captador_dist_members_org ON captador_distribution_members(organization_id);
`;

const step52QuoteImportMappings = `
CREATE TABLE IF NOT EXISTS crm_quote_import_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  seller_name VARCHAR(255) NOT NULL,
  channel VARCHAR(100) NOT NULL DEFAULT '',
  quote_status VARCHAR(20) NOT NULL DEFAULT 'open',
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  funnel_id UUID REFERENCES crm_funnels(id) ON DELETE SET NULL,
  stage_id UUID REFERENCES crm_stages(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id, seller_name, channel, quote_status)
);

CREATE INDEX IF NOT EXISTS idx_crm_quote_import_mappings_org ON crm_quote_import_mappings(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_quote_import_mappings_seller ON crm_quote_import_mappings(organization_id, seller_name);
`;

const step56Logistics = `
CREATE TABLE IF NOT EXISTS logistics_shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  company_name VARCHAR(255),
  client_name VARCHAR(500) NOT NULL,
  invoice_number VARCHAR(100),
  order_number VARCHAR(100),
  requested_date DATE,
  departure_date DATE,
  estimated_delivery DATE,
  actual_delivery DATE,
  carrier VARCHAR(255),
  carrier_quote_code VARCHAR(100),
  volumes INTEGER DEFAULT 0,
  freight_paid NUMERIC(15,2) DEFAULT 0,
  freight_actual_paid NUMERIC(15,2) DEFAULT 0,
  freight_invoiced NUMERIC(15,2) DEFAULT 0,
  tax_value NUMERIC(15,2) DEFAULT 0,
  real_cost NUMERIC(15,2) DEFAULT 0,
  status VARCHAR(100) DEFAULT 'Pendente',
  channel VARCHAR(100),
  deal_id UUID,
  requester_id UUID REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  import_batch_id UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_logistics_shipments_org ON logistics_shipments(organization_id);
CREATE INDEX IF NOT EXISTS idx_logistics_shipments_order ON logistics_shipments(order_number);
CREATE INDEX IF NOT EXISTS idx_logistics_shipments_carrier_code ON logistics_shipments(carrier_quote_code);
CREATE INDEX IF NOT EXISTS idx_logistics_shipments_batch ON logistics_shipments(import_batch_id);

-- Unique constraint for upsert by org + order_number
CREATE UNIQUE INDEX IF NOT EXISTS idx_logistics_shipments_org_order_unique
  ON logistics_shipments(organization_id, order_number)
  WHERE order_number IS NOT NULL AND order_number != '';

-- Import batch history table
CREATE TABLE IF NOT EXISTS logistics_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  row_count INTEGER DEFAULT 0,
  total_freight_paid NUMERIC(15,2) DEFAULT 0,
  total_freight_invoiced NUMERIC(15,2) DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_logistics_import_batches_org ON logistics_import_batches(organization_id);

-- Add import_batch_id column if missing (existing installs)
DO $$ BEGIN
  ALTER TABLE logistics_shipments ADD COLUMN IF NOT EXISTS import_batch_id UUID;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Add freight_actual_paid column (valor efetivamente pago posteriormente)
DO $$ BEGIN
  ALTER TABLE logistics_shipments ADD COLUMN IF NOT EXISTS freight_actual_paid NUMERIC(15,2) DEFAULT 0;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Plan column for Logistics
DO $$ BEGIN
  ALTER TABLE plans ADD COLUMN IF NOT EXISTS has_logistics BOOLEAN DEFAULT false;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Add logistics to organizations modules_enabled
UPDATE organizations
SET modules_enabled = modules_enabled || '{"logistics": false}'::jsonb
WHERE modules_enabled IS NOT NULL
  AND NOT (modules_enabled ? 'logistics');

-- Permission columns
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_view_logistics BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_edit_logistics BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS can_delete_logistics BOOLEAN DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
`;

const step57DealQuoteFields = `
DO $$ BEGIN
  ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS quote_carrier VARCHAR(255);
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS quote_value NUMERIC(15,2) DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS quote_code VARCHAR(100);
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
`;

const step58CnaeGroups = `
ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS cnae_principal VARCHAR(255);

CREATE TABLE IF NOT EXISTS crm_cnae_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    cnae_codes JSONB NOT NULL DEFAULT '[]',
    color VARCHAR(20) DEFAULT '#3b82f6',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_cnae_groups_org ON crm_cnae_groups(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_companies_cnae ON crm_companies(cnae_principal);
`;

const step59Expenses = `
-- Expense Reports / Prestação de Contas

CREATE TABLE IF NOT EXISTS expense_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  submitted_at TIMESTAMP WITH TIME ZONE,
  approved_at TIMESTAMP WITH TIME ZONE,
  approved_by UUID REFERENCES users(id),
  rejected_at TIMESTAMP WITH TIME ZONE,
  rejected_by UUID REFERENCES users(id),
  rejection_reason TEXT,
  paid_at TIMESTAMP WITH TIME ZONE,
  paid_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID,
  report_id UUID REFERENCES expense_reports(id) ON DELETE SET NULL,
  category VARCHAR(50) NOT NULL,
  description VARCHAR(500),
  amount DECIMAL(12,2) NOT NULL,
  expense_date DATE NOT NULL,
  expense_time TIME,
  payment_type VARCHAR(50),
  location VARCHAR(255),
  establishment VARCHAR(255),
  cnpj VARCHAR(20),
  receipt_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_items_org ON expense_items(organization_id);
CREATE INDEX IF NOT EXISTS idx_expense_items_user ON expense_items(user_id);
CREATE INDEX IF NOT EXISTS idx_expense_items_report ON expense_items(report_id);
CREATE INDEX IF NOT EXISTS idx_expense_reports_org ON expense_reports(organization_id);
CREATE INDEX IF NOT EXISTS idx_expense_reports_user ON expense_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_expense_reports_status ON expense_reports(status);
`;

const step60AIExpenseContacts = `
-- AI Agent Expense capability enum
DO $$ BEGIN
  ALTER TYPE agent_capability ADD VALUE IF NOT EXISTS 'manage_expenses';
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Authorized contacts for expense management via AI
CREATE TABLE IF NOT EXISTS ai_agent_expense_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_expense_contacts_agent ON ai_agent_expense_contacts(agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_expense_contacts_phone ON ai_agent_expense_contacts(phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_expense_contacts_agent_phone ON ai_agent_expense_contacts(agent_id, phone);
`;

const step61LicitacaoAI = `
-- ===================== LICITACAO AI TABLES =====================

-- Configuração IA por organização para análise de editais
CREATE TABLE IF NOT EXISTS licitacao_ai_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  is_enabled BOOLEAN DEFAULT false,
  use_org_ai_config BOOLEAN DEFAULT true,
  ai_provider VARCHAR(20) DEFAULT 'openai',
  ai_model VARCHAR(100) DEFAULT 'gpt-4o-mini',
  ai_api_key TEXT,
  analysis_prompt TEXT DEFAULT 'Você é um especialista em licitações públicas brasileiras. Analise o edital fornecido e extraia informações detalhadas.',
  compliance_prompt TEXT DEFAULT 'Compare os produtos/serviços da empresa com os itens do edital e identifique quais itens podem ser atendidos.',
  max_tokens INTEGER DEFAULT 4000,
  temperature NUMERIC(2,1) DEFAULT 0.3,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(organization_id)
);

CREATE INDEX IF NOT EXISTS idx_licitacao_ai_config_org ON licitacao_ai_config(organization_id);

-- Base de produtos da empresa para RAG
CREATE TABLE IF NOT EXISTS licitacao_ai_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  code VARCHAR(100),
  name VARCHAR(500) NOT NULL,
  description TEXT,
  category VARCHAR(255),
  specifications TEXT,
  unit VARCHAR(50),
  unit_price NUMERIC(15,2),
  brand VARCHAR(255),
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_licitacao_ai_products_org ON licitacao_ai_products(organization_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_ai_products_name ON licitacao_ai_products(organization_id, name);

-- Chunks de produtos para busca RAG
CREATE TABLE IF NOT EXISTS licitacao_ai_product_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES licitacao_ai_products(id) ON DELETE CASCADE NOT NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  content TEXT NOT NULL,
  embedding JSONB,
  content_hash VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_licitacao_ai_product_chunks_org ON licitacao_ai_product_chunks(organization_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_ai_product_chunks_product ON licitacao_ai_product_chunks(product_id);

-- Análises de editais
CREATE TABLE IF NOT EXISTS licitacao_ai_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  licitacao_id UUID REFERENCES licitacoes(id) ON DELETE CASCADE NOT NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  status VARCHAR(30) DEFAULT 'pending',
  edital_text TEXT,
  summary TEXT,
  dates_extracted JSONB DEFAULT '[]',
  required_documents JSONB DEFAULT '[]',
  edital_items JSONB DEFAULT '[]',
  product_matches JSONB DEFAULT '[]',
  compliance_analysis TEXT,
  compliance_score INTEGER,
  risk_assessment TEXT,
  recommendations TEXT,
  tokens_used INTEGER DEFAULT 0,
  model_used VARCHAR(100),
  error_message TEXT,
  analyzed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_licitacao_ai_analyses_licitacao ON licitacao_ai_analyses(licitacao_id);
CREATE INDEX IF NOT EXISTS idx_licitacao_ai_analyses_org ON licitacao_ai_analyses(organization_id);
`;

const step62Surveys = `
CREATE TABLE IF NOT EXISTS surveys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  introduction TEXT,
  thumbnail_url TEXT,
  status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'closed')),
  template_type VARCHAR(50),
  share_slug VARCHAR(100) UNIQUE,
  require_name BOOLEAN DEFAULT true,
  require_whatsapp BOOLEAN DEFAULT false,
  require_email BOOLEAN DEFAULT false,
  allow_anonymous BOOLEAN DEFAULT false,
  thank_you_message TEXT DEFAULT 'Obrigado por responder nossa pesquisa!',
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS survey_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id UUID NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  field_type VARCHAR(30) NOT NULL CHECK (field_type IN ('nps', 'rating', 'text', 'textarea', 'select', 'multi_select', 'yes_no', 'scale')),
  label TEXT NOT NULL,
  description TEXT,
  required BOOLEAN DEFAULT false,
  options JSONB,
  min_value INT,
  max_value INT,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS survey_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id UUID NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  respondent_name VARCHAR(255),
  respondent_whatsapp VARCHAR(30),
  respondent_email VARCHAR(255),
  answers JSONB NOT NULL DEFAULT '{}',
  metadata JSONB DEFAULT '{}',
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_surveys_org ON surveys(organization_id);
CREATE INDEX IF NOT EXISTS idx_surveys_slug ON surveys(share_slug);
CREATE INDEX IF NOT EXISTS idx_survey_fields_survey ON survey_fields(survey_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_survey_responses_survey ON survey_responses(survey_id, submitted_at DESC);
`;

const step63OnlineQuotes = `
-- Modulo de Orcamentos Online

-- Tabelas de Preços (Price Lists)
CREATE TABLE IF NOT EXISTS price_lists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, name)
);

-- Produtos na Tabela de Preço
CREATE TABLE IF NOT EXISTS price_list_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    price_list_id UUID REFERENCES price_lists(id) ON DELETE CASCADE NOT NULL,
    product_code VARCHAR(100) NOT NULL,
    product_name VARCHAR(255) NOT NULL,
    description TEXT,
    cost_price DECIMAL(15, 2) DEFAULT 0,
    sale_price DECIMAL(15, 2) DEFAULT 0,
    min_price DECIMAL(15, 2),
    unit VARCHAR(20) DEFAULT 'un',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(price_list_id, product_code)
);

-- Permissões de acesso às tabelas de preço
CREATE TABLE IF NOT EXISTS price_list_access (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    price_list_id UUID REFERENCES price_lists(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    group_id UUID REFERENCES crm_user_groups(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CHECK (user_id IS NOT NULL OR group_id IS NOT NULL)
);

-- Orçamentos Online (Quotes)
CREATE TABLE IF NOT EXISTS online_quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    client_name VARCHAR(255) NOT NULL,
    client_document VARCHAR(20),
    client_email VARCHAR(255),
    client_phone VARCHAR(50),
    price_list_id UUID REFERENCES price_lists(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'draft',
    total_value DECIMAL(15, 2) DEFAULT 0,
    total_cost DECIMAL(15, 2) DEFAULT 0,
    margin_percent DECIMAL(5, 2),
    cover_image_url TEXT,
    footer_text TEXT,
    valid_until DATE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Itens do Orçamento
CREATE TABLE IF NOT EXISTS online_quote_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id UUID REFERENCES online_quotes(id) ON DELETE CASCADE NOT NULL,
    product_code VARCHAR(100) NOT NULL,
    product_name VARCHAR(255) NOT NULL,
    quantity DECIMAL(15, 3) NOT NULL DEFAULT 1,
    unit_price DECIMAL(15, 2) NOT NULL,
    cost_price DECIMAL(15, 2) NOT NULL,
    total_price DECIMAL(15, 2) NOT NULL,
    discount_percent DECIMAL(5, 2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Configurações Globais
CREATE TABLE IF NOT EXISTS online_quotes_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE UNIQUE NOT NULL,
    default_cover_image TEXT,
    default_footer TEXT,
    show_cost_to_roles VARCHAR[] DEFAULT ARRAY['admin', 'manager'],
    delivery_terms JSONB DEFAULT '[]'::jsonb,
    payment_terms_options JSONB DEFAULT '[]'::jsonb,
    default_shipping_type VARCHAR(3) DEFAULT 'cif',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_list_org ON price_lists(organization_id);
CREATE INDEX IF NOT EXISTS idx_price_list_items_list ON price_list_items(price_list_id);
CREATE INDEX IF NOT EXISTS idx_price_list_access_user ON price_list_access(user_id);
CREATE INDEX IF NOT EXISTS idx_price_list_access_group ON price_list_access(group_id);
CREATE INDEX IF NOT EXISTS idx_online_quotes_org ON online_quotes(organization_id);
CREATE INDEX IF NOT EXISTS idx_online_quotes_user ON online_quotes(user_id);
`;

const step64OnlineQuotesImages = `
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_list_items' AND column_name = 'image_url') THEN
        ALTER TABLE price_list_items ADD COLUMN image_url TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_list_items' AND column_name = 'category') THEN
        ALTER TABLE price_list_items ADD COLUMN category VARCHAR(255);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_list_items' AND column_name = 'subcategory') THEN
        ALTER TABLE price_list_items ADD COLUMN subcategory VARCHAR(255);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_list_items' AND column_name = 'brand') THEN
        ALTER TABLE price_list_items ADD COLUMN brand VARCHAR(255);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quotes' AND column_name = 'include_images') THEN
        ALTER TABLE online_quotes ADD COLUMN include_images BOOLEAN DEFAULT true;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quote_items' AND column_name = 'image_url') THEN
        ALTER TABLE online_quote_items ADD COLUMN image_url TEXT;
    END IF;
EXCEPTION WHEN others THEN null; END $$;
`;

const step65OnlineQuoteTemplates = `
-- Tabela de Modelos de Capa (Folha de Rosto)
CREATE TABLE IF NOT EXISTS online_quote_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    cover_url TEXT,
    header_text TEXT,
    footer_text TEXT,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_lists' AND column_name = 'segment') THEN
        ALTER TABLE price_lists ADD COLUMN segment TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_lists' AND column_name = 'default_template_id') THEN
        ALTER TABLE price_lists ADD COLUMN default_template_id UUID REFERENCES online_quote_templates(id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quotes' AND column_name = 'template_id') THEN
        ALTER TABLE online_quotes ADD COLUMN template_id UUID REFERENCES online_quote_templates(id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_lists' AND column_name = 'is_master') THEN
        ALTER TABLE price_lists ADD COLUMN is_master BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_lists' AND column_name = 'markup_percentage') THEN
        ALTER TABLE price_lists ADD COLUMN markup_percentage DECIMAL(10, 2) DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'price_lists' AND column_name = 'allowed_templates') THEN
        ALTER TABLE price_lists ADD COLUMN allowed_templates JSONB DEFAULT '[]'::jsonb;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quotes' AND column_name = 'footer_config') THEN
        ALTER TABLE online_quotes ADD COLUMN footer_config JSONB;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quote_templates' AND column_name = 'footer_config') THEN
        ALTER TABLE online_quote_templates ADD COLUMN footer_config JSONB;
    END IF;
EXCEPTION WHEN others THEN null; END $$;
`;

const step66OnlineQuoteItemsDiscount = `
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quote_items' AND column_name = 'discount_type') THEN
        ALTER TABLE online_quote_items ADD COLUMN discount_type VARCHAR(20) DEFAULT 'fixed';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quote_items' AND column_name = 'discount_value') THEN
        ALTER TABLE online_quote_items ADD COLUMN discount_value DECIMAL(15, 2) DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quotes' AND column_name = 'payment_terms') THEN
        ALTER TABLE online_quotes ADD COLUMN payment_terms VARCHAR(100);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'online_quotes' AND column_name = 'payment_method') THEN
        ALTER TABLE online_quotes ADD COLUMN payment_method VARCHAR(100);
    END IF;
EXCEPTION WHEN others THEN null; END $$;
`;

const step67CalcCategories = `
CREATE TABLE IF NOT EXISTS calc_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES calc_categories(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  slug VARCHAR(150) NOT NULL UNIQUE,
  lux INTEGER NOT NULL DEFAULT 300,
  icon VARCHAR(50) DEFAULT 'Building2',
  scope VARCHAR(20) NOT NULL DEFAULT 'indoor',
  pole_height_min NUMERIC(5,2),
  pole_height_max NUMERIC(5,2),
  pole_uniformity NUMERIC(4,2),
  position INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_calc_categories_parent ON calc_categories(parent_id);
CREATE INDEX IF NOT EXISTS idx_calc_categories_scope ON calc_categories(scope);

INSERT INTO calc_categories (name, slug, lux, icon, scope, position) VALUES
  ('Escritório','office',500,'Briefcase','indoor',1),
  ('Loja/Comércio','retail',500,'Building2','indoor',2),
  ('Galpão/Depósito','warehouse',200,'Home','indoor',3),
  ('Fábrica','factory',300,'Zap','indoor',4),
  ('Escola/Sala de Aula','classroom',500,'Monitor','indoor',5),
  ('Saúde/Hospital','hospital',300,'ShieldCheck','indoor',6),
  ('Corredor/Circulação','corridor',100,'Ruler','indoor',7),
  ('Sala de Reunião','meeting',500,'Layout','indoor',8),
  ('Sala de Cirurgia','surgery',1000,'ShieldCheck','indoor',9),
  ('Cozinha/Refeitório','kitchen',300,'Home','indoor',10),
  ('Desenho Técnico','drawing',750,'Ruler','indoor',11),
  ('Sanitários','bathroom',200,'Home','indoor',12),
  ('Estacionamento Interno','parking-indoor',75,'Building2','indoor',13)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO calc_categories (name, slug, lux, icon, scope, position) VALUES
  ('Petro / Postos de Combustível','petro',150,'Zap','indoor',20)
ON CONFLICT (slug) DO NOTHING;

DO $petro$
DECLARE petro_id UUID;
BEGIN
  SELECT id INTO petro_id FROM calc_categories WHERE slug = 'petro';
  IF petro_id IS NOT NULL THEN
    INSERT INTO calc_categories (parent_id, name, slug, lux, icon, scope, position) VALUES
      (petro_id, 'Pista de Abastecimento','petro-pista',150,'Zap','indoor',1),
      (petro_id, 'Área de Estacionamento (Pública)','petro-estacionamento',75,'Building2','indoor',2),
      (petro_id, 'Loja de Conveniência','petro-loja',500,'Building2','indoor',3),
      (petro_id, 'Área de Troca de Óleo','petro-troca-oleo',500,'Ruler','indoor',4)
    ON CONFLICT (slug) DO NOTHING;
  END IF;
END $petro$;

INSERT INTO calc_categories
  (name, slug, lux, icon, scope, pole_height_min, pole_height_max, pole_uniformity, position) VALUES
  ('Via Local / Residencial','pub-residencial',15,'Home','public_lighting',6,8,0.20,1),
  ('Via Coletora / Avenida','pub-coletora',20,'Ruler','public_lighting',9,10,0.25,2),
  ('Via Arterial / Avenida Larga','pub-arterial',30,'Layout','public_lighting',11,12,0.30,3),
  ('Rodovia / Anel Viário','pub-rodovia',30,'Zap','public_lighting',13,15,0.40,4),
  ('Pátio / Posto / Área Aberta','pub-patio',100,'Building2','public_lighting',8,12,0.40,5),
  ('Praça / Área de Lazer','pub-praca',20,'Home','public_lighting',6,9,0.25,6),
  ('Quadra Esportiva (recreativa)','pub-quadra',200,'Layout','public_lighting',10,14,0.50,7)
ON CONFLICT (slug) DO NOTHING;
`;

// ============================================
// STEP 68: NFC Cards Module
// ============================================
const step68NFC = `
CREATE TABLE IF NOT EXISTS nfc_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  uid VARCHAR(100) UNIQUE NOT NULL,
  chip_type VARCHAR(20) DEFAULT 'NTAG215',
  status VARCHAR(20) DEFAULT 'inactive',
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  company_name VARCHAR(255),
  public_slug VARCHAR(20) UNIQUE NOT NULL,
  public_url TEXT,
  qr_code_url TEXT,
  plan VARCHAR(20) DEFAULT 'card',
  activated_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nfc_card_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id UUID UNIQUE REFERENCES nfc_cards(id) ON DELETE CASCADE NOT NULL,
  display_name VARCHAR(255),
  role_title VARCHAR(255),
  company_name VARCHAR(255),
  company_logo_url TEXT,
  company_description TEXT,
  photo_url TEXT,
  bio TEXT,
  phone VARCHAR(50),
  whatsapp VARCHAR(50),
  email VARCHAR(255),
  website TEXT,
  address TEXT,
  linkedin TEXT,
  instagram TEXT,
  facebook TEXT,
  youtube TEXT,
  theme JSONB DEFAULT '{}'::jsonb,
  meta_pixel_id VARCHAR(100),
  ga_id VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nfc_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  card_id UUID REFERENCES nfc_cards(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  material_type VARCHAR(40) DEFAULT 'pdf',
  file_url TEXT NOT NULL,
  thumbnail_url TEXT,
  requires_lead BOOLEAN DEFAULT true,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nfc_reads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id UUID REFERENCES nfc_cards(id) ON DELETE CASCADE NOT NULL,
  read_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ip VARCHAR(64),
  city VARCHAR(120),
  state VARCHAR(120),
  country VARCHAR(120),
  device VARCHAR(60),
  browser VARCHAR(60),
  os VARCHAR(60),
  utm_source VARCHAR(120),
  utm_medium VARCHAR(120),
  utm_campaign VARCHAR(120),
  utm_term VARCHAR(120),
  utm_content VARCHAR(120),
  referrer TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS nfc_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id UUID REFERENCES nfc_cards(id) ON DELETE CASCADE NOT NULL,
  material_id UUID REFERENCES nfc_materials(id) ON DELETE SET NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  whatsapp VARCHAR(50),
  email VARCHAR(255),
  company VARCHAR(255),
  role_title VARCHAR(255),
  utm_source VARCHAR(120),
  utm_medium VARCHAR(120),
  utm_campaign VARCHAR(120),
  ip VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nfc_cards_org ON nfc_cards(organization_id);
CREATE INDEX IF NOT EXISTS idx_nfc_cards_user ON nfc_cards(user_id);
CREATE INDEX IF NOT EXISTS idx_nfc_cards_slug ON nfc_cards(public_slug);
CREATE INDEX IF NOT EXISTS idx_nfc_reads_card ON nfc_reads(card_id);
CREATE INDEX IF NOT EXISTS idx_nfc_reads_at ON nfc_reads(read_at);
CREATE INDEX IF NOT EXISTS idx_nfc_leads_card ON nfc_leads(card_id);
CREATE INDEX IF NOT EXISTS idx_nfc_leads_org ON nfc_leads(organization_id);
CREATE INDEX IF NOT EXISTS idx_nfc_materials_card ON nfc_materials(card_id);
CREATE INDEX IF NOT EXISTS idx_nfc_materials_org ON nfc_materials(organization_id);

-- Showcase, catalog CTA & material categories (added later)
DO $$ BEGIN
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS showcase_title VARCHAR(255);
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS showcase_description TEXT;
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS showcase_image_url TEXT;
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS catalog_cta_enabled BOOLEAN DEFAULT true;
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS catalog_cta_title VARCHAR(255);
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS catalog_cta_subtitle TEXT;
  ALTER TABLE nfc_card_profiles ADD COLUMN IF NOT EXISTS selected_categories JSONB DEFAULT '[]'::jsonb;
  ALTER TABLE nfc_materials ADD COLUMN IF NOT EXISTS category VARCHAR(120);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_nfc_materials_category ON nfc_materials(category);

-- Visual categories per organization (image + name shown on public card)
CREATE TABLE IF NOT EXISTS nfc_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  image_url TEXT,
  position INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_nfc_categories_org ON nfc_categories(organization_id);

`;

const step70EAD = `
CREATE TABLE IF NOT EXISTS ead_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpf VARCHAR(11) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(200) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  company VARCHAR(200),
  city VARCHAR(120),
  state VARCHAR(40),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_students_email ON ead_students(lower(email));

CREATE TABLE IF NOT EXISTS ead_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  description TEXT,
  cover_url TEXT,
  published BOOLEAN DEFAULT false,
  has_certificate BOOLEAN DEFAULT true,
  passing_score INT DEFAULT 100,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE ead_courses ADD COLUMN IF NOT EXISTS has_certificate BOOLEAN DEFAULT true;
ALTER TABLE ead_courses ADD COLUMN IF NOT EXISTS passing_score INT DEFAULT 100;

CREATE TABLE IF NOT EXISTS ead_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  order_index INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_modules_course ON ead_modules(course_id);

CREATE TABLE IF NOT EXISTS ead_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES ead_modules(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  youtube_url TEXT NOT NULL,
  description TEXT,
  order_index INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE ead_lessons ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES ead_modules(id) ON DELETE SET NULL;
ALTER TABLE ead_lessons ADD COLUMN IF NOT EXISTS description TEXT;
CREATE INDEX IF NOT EXISTS idx_ead_lessons_course ON ead_lessons(course_id);
CREATE INDEX IF NOT EXISTS idx_ead_lessons_module ON ead_lessons(module_id);

CREATE TABLE IF NOT EXISTS ead_manuals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  cover_url TEXT,
  file_url TEXT NOT NULL,
  order_index INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_manuals_course ON ead_manuals(course_id);

CREATE TABLE IF NOT EXISTS ead_quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  order_index INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_quiz_questions_course ON ead_quiz_questions(course_id);

CREATE TABLE IF NOT EXISTS ead_quiz_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES ead_quiz_questions(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  is_correct BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_quiz_options_question ON ead_quiz_options(question_id);

CREATE TABLE IF NOT EXISTS ead_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES ead_students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  status VARCHAR(40) DEFAULT 'in_progress',
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, course_id)
);

CREATE TABLE IF NOT EXISTS ead_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES ead_students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  score NUMERIC(6,2) DEFAULT 0,
  total INT DEFAULT 0,
  correct INT DEFAULT 0,
  passed BOOLEAN DEFAULT false,
  answers JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_attempts_sc ON ead_attempts(student_id, course_id);

CREATE TABLE IF NOT EXISTS ead_certificate_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID UNIQUE NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  image_url TEXT,
  width INT,
  height INT,
  fields JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ead_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES ead_students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  pdf_url TEXT NOT NULL,
  issued_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, course_id)
);
CREATE INDEX IF NOT EXISTS idx_ead_certificates_student ON ead_certificates(student_id);

-- ===== EAD BRANDS (marcas / programas de instalador) =====
CREATE TABLE IF NOT EXISTS ead_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(160) NOT NULL,
  logo_url TEXT,
  cover_url TEXT,
  primary_color VARCHAR(20) DEFAULT '#0ea5e9',
  accent_color VARCHAR(20) DEFAULT '#0284c7',
  welcome_title VARCHAR(200),
  welcome_text TEXT,
  signup_fields JSONB DEFAULT '[
    {"key":"name","label":"Nome completo","type":"text","required":true},
    {"key":"cpf","label":"CPF","type":"cpf","required":true},
    {"key":"email","label":"E-mail","type":"email","required":true},
    {"key":"phone","label":"WhatsApp","type":"phone","required":true},
    {"key":"password","label":"Senha","type":"password","required":true},
    {"key":"company","label":"Empresa","type":"text","required":false},
    {"key":"city","label":"Cidade","type":"text","required":false},
    {"key":"state","label":"Estado","type":"uf","required":false}
  ]'::jsonb,
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  notify_connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
  approval_message TEXT DEFAULT 'Ola {nome}! Seu cadastro na area {marca} foi aprovado. Acesse: {link}',
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ead_brands_slug ON ead_brands(slug);

ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS brand_id UUID REFERENCES ead_brands(id) ON DELETE SET NULL;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'approved';
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS extra_fields JSONB DEFAULT '{}'::jsonb;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS rejected_reason TEXT;
ALTER TABLE ead_students ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
ALTER TABLE ead_students ALTER COLUMN password_hash DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ead_students_brand ON ead_students(brand_id);
CREATE INDEX IF NOT EXISTS idx_ead_students_status ON ead_students(status);

-- Cursos vinculados a marca (NULL = global, visivel a todos)
ALTER TABLE ead_courses ADD COLUMN IF NOT EXISTS brand_id UUID REFERENCES ead_brands(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_ead_courses_brand ON ead_courses(brand_id);

-- Aulas: suporte a vídeo próprio (upload) ou YouTube
ALTER TABLE ead_lessons ADD COLUMN IF NOT EXISTS video_type VARCHAR(20) DEFAULT 'youtube';
ALTER TABLE ead_lessons ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE ead_lessons ADD COLUMN IF NOT EXISTS duration_seconds INT;
ALTER TABLE ead_lessons ALTER COLUMN youtube_url DROP NOT NULL;

-- Progresso de aulas por aluno
CREATE TABLE IF NOT EXISTS ead_lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES ead_students(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES ead_lessons(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES ead_courses(id) ON DELETE CASCADE,
  watched_seconds INT DEFAULT 0,
  last_position INT DEFAULT 0,
  total_seconds INT,
  completed BOOLEAN DEFAULT false,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS idx_ead_lesson_progress_student ON ead_lesson_progress(student_id);
CREATE INDEX IF NOT EXISTS idx_ead_lesson_progress_course ON ead_lesson_progress(course_id);
`;


const step71RhPunches = `
DO $$ BEGIN
  ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS hire_date DATE;
  ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS contract_type VARCHAR(20);
  ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS base_salary NUMERIC(12,2);
  ALTER TABLE organization_members ADD COLUMN IF NOT EXISTS salary_composition JSONB DEFAULT '[]'::jsonb;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS rh_punches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  punch_type VARCHAR(20) NOT NULL,
  punched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source VARCHAR(20) NOT NULL DEFAULT 'app',
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  location_id UUID REFERENCES rh_authorized_locations(id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rh_punches_org_date ON rh_punches(organization_id, punched_at);
CREATE INDEX IF NOT EXISTS idx_rh_punches_user_date ON rh_punches(user_id, punched_at);

CREATE TABLE IF NOT EXISTS rh_punch_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  punch_id UUID REFERENCES rh_punches(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  action VARCHAR(20) NOT NULL,
  before_data JSONB,
  after_data JSONB,
  reason TEXT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rh_punch_audit_punch ON rh_punch_audit(punch_id);
CREATE INDEX IF NOT EXISTS idx_rh_punch_audit_org ON rh_punch_audit(organization_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON rh_punches TO authenticated;
GRANT ALL ON rh_punches TO service_role;
GRANT SELECT, INSERT ON rh_punch_audit TO authenticated;
GRANT ALL ON rh_punch_audit TO service_role;
`;

// Portal de Representantes isolado (rp_*) — NÃO reaproveita crm_representatives/rep_portal_*
const step72RepresentativesPortal = `
CREATE TABLE IF NOT EXISTS rp_representatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(200) NOT NULL,
  phone VARCHAR(40),
  password_hash TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  invite_token_hash TEXT,
  invite_token_expires_at TIMESTAMPTZ,
  invite_token_purpose VARCHAR(20),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT rp_representatives_email_org_unique UNIQUE (organization_id, email)
);
CREATE INDEX IF NOT EXISTS idx_rp_representatives_org ON rp_representatives(organization_id);
CREATE INDEX IF NOT EXISTS idx_rp_representatives_email ON rp_representatives(lower(email));
CREATE INDEX IF NOT EXISTS idx_rp_representatives_invite_token ON rp_representatives(invite_token_hash) WHERE invite_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS rp_companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  representative_id UUID NOT NULL REFERENCES rp_representatives(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  document VARCHAR(20),
  email VARCHAR(200),
  phone VARCHAR(40),
  city VARCHAR(120),
  state VARCHAR(40),
  notes TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rp_companies_rep ON rp_companies(representative_id);

CREATE TABLE IF NOT EXISTS rp_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  representative_id UUID NOT NULL REFERENCES rp_representatives(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES rp_companies(id) ON DELETE RESTRICT,
  order_number VARCHAR(60),
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  items JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rp_orders_rep ON rp_orders(representative_id);
CREATE INDEX IF NOT EXISTS idx_rp_orders_company ON rp_orders(company_id);
CREATE INDEX IF NOT EXISTS idx_rp_orders_date ON rp_orders(order_date);
`;

// Portal Comercial (com_*) — módulo unificado que fundirá rp_* (login isolado)
// e representative-portal.js/rep_portal_* (dados reais, migração faseada).
// com_actors: um registro por pessoa que atua no portal — interna (user_id
// aponta para users, sem senha própria) ou externa (password_hash próprio,
// mesmo fluxo de convite/ativação já usado em rp_representatives).
const step73ComercialPortalCore = `
CREATE TABLE IF NOT EXISTS com_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT com_teams_org_name_unique UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_com_teams_org ON com_teams(organization_id);

CREATE TABLE IF NOT EXISTS com_actors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,        -- interno: reaproveita login do CRM
  name VARCHAR(200) NOT NULL,
  email VARCHAR(200) NOT NULL,
  phone VARCHAR(40),
  password_hash TEXT,                                          -- externo: NULL até ativar via link de convite
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  temp_password_expires_at TIMESTAMPTZ,
  password_changed_at TIMESTAMPTZ,
  profile VARCHAR(20) NOT NULL DEFAULT 'vendedor',              -- admin | gerente | vendedor | parceiro
  team_id UUID REFERENCES com_teams(id) ON DELETE SET NULL,
  default_price_list_id UUID REFERENCES price_lists(id) ON DELETE SET NULL,
  max_discount_percent NUMERIC(5,2),
  can_view_costs BOOLEAN NOT NULL DEFAULT false,
  can_view_margin BOOLEAN NOT NULL DEFAULT false,
  can_edit_price_manually BOOLEAN NOT NULL DEFAULT false,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',                -- pending | active | blocked
  invite_token_hash TEXT,
  invite_token_expires_at TIMESTAMPTZ,
  invite_token_purpose VARCHAR(20),                             -- 'invite' | 'reset'
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT com_actors_org_email_unique UNIQUE (organization_id, email)
);
CREATE INDEX IF NOT EXISTS idx_com_actors_org ON com_actors(organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_com_actors_user_unique ON com_actors(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_com_actors_email ON com_actors(lower(email));
CREATE INDEX IF NOT EXISTS idx_com_actors_team ON com_actors(team_id);
CREATE INDEX IF NOT EXISTS idx_com_actors_invite_token ON com_actors(invite_token_hash) WHERE invite_token_hash IS NOT NULL;
ALTER TABLE com_actors ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE com_actors ADD COLUMN IF NOT EXISTS temp_password_expires_at TIMESTAMPTZ;
ALTER TABLE com_actors ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE com_teams ADD COLUMN manager_actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Supervisores: uma equipe pode ter vários gerentes, mantendo manager_actor_id
-- como compatibilidade com instalações antigas.
CREATE TABLE IF NOT EXISTS com_team_supervisors (
  team_id UUID NOT NULL REFERENCES com_teams(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES com_actors(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, actor_id)
);
CREATE INDEX IF NOT EXISTS idx_com_team_supervisors_actor ON com_team_supervisors(actor_id);
INSERT INTO com_team_supervisors (team_id, actor_id)
SELECT id, manager_actor_id FROM com_teams
WHERE manager_actor_id IS NOT NULL
ON CONFLICT (team_id, actor_id) DO NOTHING;

-- Vínculo vendedor/representante × tabela de preço autorizada (item 8 do módulo comercial)
CREATE TABLE IF NOT EXISTS com_actor_price_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES com_actors(id) ON DELETE CASCADE,
  price_list_id UUID NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT com_actor_price_lists_unique UNIQUE (actor_id, price_list_id)
);
CREATE INDEX IF NOT EXISTS idx_com_actor_price_lists_actor ON com_actor_price_lists(actor_id);
`;

// Portal Comercial (Fase 2) — catálogo de produtos, clientes (PF/PJ) e
// solicitação de transferência de carteira. Reaproveita price_lists/
// price_list_items já existentes (online-quotes.js) — só ganha um FK
// opcional para o novo catálogo mestre.
const step74ComercialCatalogCustomers = `
CREATE TABLE IF NOT EXISTS com_product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, parent_id UUID REFERENCES com_product_categories(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, name, parent_id)
);
CREATE TABLE IF NOT EXISTS com_product_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, name)
);
CREATE TABLE IF NOT EXISTS com_product_regions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_com_product_categories_org ON com_product_categories(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_product_channels_org ON com_product_channels(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_product_regions_org ON com_product_regions(organization_id);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sku VARCHAR(100),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(255),
  subcategory VARCHAR(255),
  category_id UUID REFERENCES com_product_categories(id) ON DELETE SET NULL,
  subcategory_id UUID REFERENCES com_product_categories(id) ON DELETE SET NULL,
  channel_id UUID REFERENCES com_product_channels(id) ON DELETE SET NULL,
  region_id UUID REFERENCES com_product_regions(id) ON DELETE SET NULL,
  unit VARCHAR(20) DEFAULT 'un',
  image_url TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active',    -- active | inactive
  cost_price NUMERIC(15,2) DEFAULT 0,
  base_price NUMERIC(15,2) DEFAULT 0,
  specs JSONB DEFAULT '{}',                         -- potência, temperatura de cor, dimensão, modelo, garantia...
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_org ON products(organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_org_sku_unique ON products(organization_id, sku) WHERE sku IS NOT NULL AND sku <> '';

DO $$ BEGIN
  ALTER TABLE price_list_items ADD COLUMN product_id UUID REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS com_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  type VARCHAR(2) NOT NULL DEFAULT 'pj',            -- pj | pf
  company_name VARCHAR(255) NOT NULL,               -- razão social (pj) ou nome (pf)
  trade_name VARCHAR(255),                          -- nome fantasia (pj)
  cnpj VARCHAR(20),
  cpf VARCHAR(20),
  state_registration VARCHAR(50),
  phone VARCHAR(40),
  whatsapp VARCHAR(40),
  email VARCHAR(200),
  contact_name VARCHAR(200),
  contact_role VARCHAR(100),
  zip_code VARCHAR(20),
  address VARCHAR(255),
  address_number VARCHAR(50),
  address_complement VARCHAR(120),
  neighborhood VARCHAR(120),
  city VARCHAR(120),
  state VARCHAR(40),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  origin VARCHAR(100),
  tags JSONB DEFAULT '[]',
  notes TEXT,
  price_list_id UUID REFERENCES price_lists(id) ON DELETE SET NULL,  -- override de tabela por cliente (item 9)
  created_by UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_customers_org ON com_customers(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_customers_owner ON com_customers(owner_actor_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_com_customers_cnpj_unique ON com_customers(organization_id, cnpj) WHERE cnpj IS NOT NULL AND cnpj <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_com_customers_cpf_unique ON com_customers(organization_id, cpf) WHERE cpf IS NOT NULL AND cpf <> '';

-- Solicitação de transferência/compartilhamento de cliente entre atores (fim do item 5)
CREATE TABLE IF NOT EXISTS com_customer_transfer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES com_customers(id) ON DELETE CASCADE,
  requested_by_actor_id UUID NOT NULL REFERENCES com_actors(id) ON DELETE CASCADE,
  target_actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',    -- pending | approved | rejected
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_com_transfer_requests_customer ON com_customer_transfer_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_com_transfer_requests_status ON com_customer_transfer_requests(status);
`;

// Portal Comercial (Fase 3) — orçamentos. Reaproveita e estende online_quotes/
// online_quote_items (schema já existia mas estava órfão, sem nenhuma rota
// usando-o — seguro de estender) em vez de criar uma tabela de orçamento nova.
const step75ComercialQuotes = `
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN customer_id UUID REFERENCES com_customers(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN sequence_number SERIAL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN quote_number VARCHAR(50);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN subtotal_value NUMERIC(15,2) DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN discount_value NUMERIC(15,2) DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN payment_terms TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN delivery_time TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN freight_value NUMERIC(15,2) DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN shipping_type VARCHAR(3) DEFAULT 'cif';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN delivery_terms JSONB DEFAULT '[]'::jsonb;
  ALTER TABLE online_quotes_config ADD COLUMN payment_terms_options JSONB DEFAULT '[]'::jsonb;
  ALTER TABLE online_quotes_config ADD COLUMN default_shipping_type VARCHAR(3) DEFAULT 'cif';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN internal_notes TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN public_token TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN viewed_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN approved_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN rejected_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN approved_by_actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_online_quotes_public_token ON online_quotes(public_token) WHERE public_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_online_quotes_actor ON online_quotes(actor_id);
CREATE INDEX IF NOT EXISTS idx_online_quotes_customer ON online_quotes(customer_id);

DO $$ BEGIN
  ALTER TABLE online_quote_items ADD COLUMN product_id UUID REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS com_quote_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES online_quotes(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  action VARCHAR(50) NOT NULL,
  from_status VARCHAR(50),
  to_status VARCHAR(50),
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_quote_history_quote ON com_quote_history(quote_id);

CREATE TABLE IF NOT EXISTS com_quote_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES online_quotes(id) ON DELETE CASCADE,
  requested_discount_percent NUMERIC(5,2),
  max_allowed_percent NUMERIC(5,2),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',    -- pending | approved | rejected
  note TEXT,
  decided_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_quote_approvals_quote ON com_quote_approvals(quote_id);
CREATE INDEX IF NOT EXISTS idx_com_quote_approvals_status ON com_quote_approvals(status);
`;

// Portal Comercial — aceite da proposta pelo cliente. Registra quem aceitou,
// quando, de onde (IP), com qual navegador e a geolocalização capturada no
// navegador, além da assinatura desenhada (data URL PNG).
const step84QuoteAcceptance = `
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN acceptance_status VARCHAR(20);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN accepted_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN accepted_by_name VARCHAR(255);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN accepted_by_document VARCHAR(20);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN accepted_by_email VARCHAR(255);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN acceptance_signature TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN acceptance_ip VARCHAR(64);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN acceptance_user_agent TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN acceptance_geolocation VARCHAR(100);
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_online_quotes_acceptance ON online_quotes(acceptance_status) WHERE acceptance_status IS NOT NULL;
`;

// Formas de pagamento selecionáveis pelo vendedor/representante (PIX, boleto,
// cartão...). Mesmo padrão de payment_terms_options: lista por organização em
// online_quotes_config. O DEFAULT deixa as opções comuns já disponíveis nas
// organizações existentes, que hoje ficam sem lista e caem em texto livre.
const step85PaymentMethods = `
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN payment_method_options JSONB DEFAULT '["PIX", "Boleto bancário", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Transferência bancária"]'::jsonb;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
`;

// Portal Comercial (Fase 4) — oportunidades (kanban configurável por
// organização) e vendas. Venda é criada por conversão de orçamento, mas com
// itens copiados (nunca um JOIN vivo) — alterar o orçamento depois não
// altera a venda já registrada (item 15).
const step76ComercialOpportunitiesSales = `
CREATE TABLE IF NOT EXISTS com_opportunity_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  is_won BOOLEAN NOT NULL DEFAULT false,
  is_lost BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT com_opportunity_stages_org_name_unique UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_com_opportunity_stages_org ON com_opportunity_stages(organization_id, position);

CREATE TABLE IF NOT EXISTS com_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES com_customers(id) ON DELETE SET NULL,
  stage_id UUID REFERENCES com_opportunity_stages(id) ON DELETE SET NULL,
  quote_id UUID REFERENCES online_quotes(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  estimated_value NUMERIC(15,2) DEFAULT 0,
  probability_percent NUMERIC(5,2),
  expected_close_date DATE,
  origin VARCHAR(100),
  notes TEXT,
  next_action TEXT,
  next_action_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'open',       -- open | won | lost
  lost_reason TEXT,
  created_by UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_opportunities_org ON com_opportunities(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_opportunities_actor ON com_opportunities(actor_id);
CREATE INDEX IF NOT EXISTS idx_com_opportunities_stage ON com_opportunities(stage_id);

CREATE TABLE IF NOT EXISTS com_opportunity_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES com_opportunities(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  field VARCHAR(50) NOT NULL,
  old_value TEXT,
  new_value TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_opportunity_history_opp ON com_opportunity_history(opportunity_id);

DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN opportunity_id UUID REFERENCES com_opportunities(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_online_quotes_opportunity ON online_quotes(opportunity_id);

CREATE TABLE IF NOT EXISTS com_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  quote_id UUID REFERENCES online_quotes(id) ON DELETE SET NULL,
  opportunity_id UUID REFERENCES com_opportunities(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES com_customers(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  sale_number VARCHAR(50),
  sequence_number SERIAL,
  status VARCHAR(20) NOT NULL DEFAULT 'confirmed',  -- confirmed | canceled
  client_name VARCHAR(255) NOT NULL,
  client_document VARCHAR(20),
  subtotal_value NUMERIC(15,2) DEFAULT 0,
  discount_value NUMERIC(15,2) DEFAULT 0,
  freight_value NUMERIC(15,2) DEFAULT 0,
  total_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  payment_terms TEXT,
  sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_sales_org ON com_sales(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_sales_actor ON com_sales(actor_id);
CREATE INDEX IF NOT EXISTS idx_com_sales_quote ON com_sales(quote_id);

CREATE TABLE IF NOT EXISTS com_sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES com_sales(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  product_code VARCHAR(100),
  product_name VARCHAR(255) NOT NULL,
  description TEXT,
  quantity NUMERIC(15,3) NOT NULL DEFAULT 1,
  unit_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_sale_items_sale ON com_sale_items(sale_id);
`;

// Portal Comercial (Fase 5) — comissão simplificada do próprio módulo (não
// mexe em commission.js/commission_rules, que é o sistema de comissão por
// faturamento ERP — contextos diferentes, convivem em paralelo).
const step77ComercialCommission = `
DO $$ BEGIN
  ALTER TABLE com_sales ADD COLUMN price_list_id UUID REFERENCES price_lists(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS com_commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE CASCADE,       -- NULL = regra padrão da organização
  price_list_id UUID REFERENCES price_lists(id) ON DELETE CASCADE, -- NULL = qualquer tabela
  percent NUMERIC(5,2) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_commission_rules_org ON com_commission_rules(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_commission_rules_actor ON com_commission_rules(actor_id);

CREATE TABLE IF NOT EXISTS com_commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES com_sales(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,
  rule_id UUID REFERENCES com_commission_rules(id) ON DELETE SET NULL,
  base_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  percent_applied NUMERIC(5,2) NOT NULL DEFAULT 0,
  amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'previsto',   -- previsto | liberado | pago
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT com_commissions_sale_unique UNIQUE (sale_id)
);
CREATE INDEX IF NOT EXISTS idx_com_commissions_org ON com_commissions(organization_id);
CREATE INDEX IF NOT EXISTS idx_com_commissions_actor ON com_commissions(actor_id);
`;

// Portal Comercial (Fase 6) — auditoria do módulo (padrão do repo: uma
// tabela de auditoria por módulo, como ghost_audit_logs/doc_signature_audit_log,
// não uma tabela global).
const step78ComercialAudit = `
CREATE TABLE IF NOT EXISTS com_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES com_actors(id) ON DELETE SET NULL,      -- quem agiu, quando é um ator do portal
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,            -- quem agiu, quando é admin via login do CRM
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id UUID,
  old_value JSONB,
  new_value JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_audit_logs_org ON com_audit_logs(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_com_audit_logs_entity ON com_audit_logs(entity_type, entity_id);
`;

// Migração de dados do módulo antigo (representative-portal.js / rep_portal_*)
// para o Portal Comercial (com_*). Este step roda em TODO boot do backend
// (como qualquer step deste arquivo) — por isso cada INSERT é idempotente
// via uma coluna legacy_*_id (nunca duplica ao rodar de novo) e cada bloco
// tem seu próprio EXCEPTION WHEN undefined_table, então em bancos onde o
// módulo antigo nunca foi usado (rep_portal_* não existe) o step não faz
// nada, silenciosamente. Representantes sem `linked_user_id` não são
// migrados automaticamente (não dá pra criar login externo sem decidir
// e-mail/senha por conta própria) — precisam ser convidados manualmente
// pelo admin do Portal Comercial depois.
// Marketing module: organization-scoped campaign content and safe upload references.
const step80Marketing = `
CREATE TABLE IF NOT EXISTS com_marketing_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, description TEXT, image_url TEXT, is_active BOOLEAN NOT NULL DEFAULT true, position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_com_marketing_categories_org ON com_marketing_categories(organization_id, position);
ALTER TABLE com_marketing_categories ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES com_marketing_categories(id) ON DELETE SET NULL;
ALTER TABLE com_marketing_categories ADD COLUMN IF NOT EXISTS image_url TEXT;
CREATE INDEX IF NOT EXISTS idx_com_marketing_categories_parent ON com_marketing_categories(organization_id, parent_id, position);
CREATE TABLE IF NOT EXISTS com_marketing_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  category_id UUID REFERENCES com_marketing_categories(id) ON DELETE SET NULL, title VARCHAR(255) NOT NULL, description TEXT,
  file_url TEXT NOT NULL, thumbnail_url TEXT, material_type VARCHAR(80), original_name VARCHAR(255), mime_type VARCHAR(120), file_size BIGINT, is_active BOOLEAN NOT NULL DEFAULT true, is_published BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0, download_count INTEGER NOT NULL DEFAULT 0, is_org_wide BOOLEAN NOT NULL DEFAULT true, created_by UUID REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE com_marketing_materials ADD COLUMN IF NOT EXISTS material_type VARCHAR(80) NOT NULL DEFAULT 'support';
ALTER TABLE com_marketing_materials ADD COLUMN IF NOT EXISTS is_org_wide BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE com_marketing_materials ADD COLUMN IF NOT EXISTS copy_text TEXT;
ALTER TABLE com_marketing_materials ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_com_marketing_materials_org ON com_marketing_materials(organization_id, position);
CREATE TABLE IF NOT EXISTS com_marketing_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, file_name VARCHAR(255) NOT NULL, url TEXT NOT NULL, mime_type VARCHAR(120), size_bytes BIGINT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_marketing_assets_org ON com_marketing_assets(organization_id, created_at DESC);
CREATE TABLE IF NOT EXISTS com_marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL, description TEXT, status VARCHAR(30) NOT NULL DEFAULT 'draft', channel VARCHAR(40) NOT NULL DEFAULT 'email',
  subject VARCHAR(255), content TEXT, asset_id UUID REFERENCES com_marketing_assets(id) ON DELETE SET NULL,
  public_token VARCHAR(96) UNIQUE, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL, updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_marketing_campaigns_org ON com_marketing_campaigns(organization_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS com_marketing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id UUID NOT NULL REFERENCES com_marketing_campaigns(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL, visitor_key VARCHAR(255), metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_marketing_events_campaign ON com_marketing_events(campaign_id, created_at DESC);
`;

const step81ComercialPdfCatalogs = `
CREATE TABLE IF NOT EXISTS com_comercial_catalogs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL, description TEXT, file_url TEXT NOT NULL, original_name VARCHAR(255), mime_type VARCHAR(120) NOT NULL DEFAULT 'application/pdf', file_size BIGINT,
  is_active BOOLEAN NOT NULL DEFAULT true, is_published BOOLEAN NOT NULL DEFAULT false, is_org_wide BOOLEAN NOT NULL DEFAULT true,
  valid_from DATE, valid_until DATE, position INTEGER NOT NULL DEFAULT 0, download_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS com_comercial_catalog_teams (
  catalog_id UUID NOT NULL REFERENCES com_comercial_catalogs(id) ON DELETE CASCADE, team_id UUID NOT NULL REFERENCES com_teams(id) ON DELETE CASCADE,
  PRIMARY KEY (catalog_id, team_id)
);
CREATE TABLE IF NOT EXISTS com_comercial_catalog_actors (
  catalog_id UUID NOT NULL REFERENCES com_comercial_catalogs(id) ON DELETE CASCADE, actor_id UUID NOT NULL REFERENCES com_actors(id) ON DELETE CASCADE,
  PRIMARY KEY (catalog_id, actor_id)
);
CREATE INDEX IF NOT EXISTS idx_com_comercial_catalogs_org ON com_comercial_catalogs(organization_id, is_published, position);
`;

// Propriedade de cliente no nível da equipe: clientes importados sem vendedor
// individual ficam visíveis a membros e supervisores da equipe responsável.
const step82ComercialCustomerTeamOwner = `
DO $$ BEGIN
  ALTER TABLE com_customers ADD COLUMN owner_team_id UUID REFERENCES com_teams(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_com_customers_owner_team ON com_customers(owner_team_id);
-- Backfill: clientes com dono herdaram a equipe do dono; sem dono, permanece NULL.
UPDATE com_customers c
SET owner_team_id = a.team_id
FROM com_actors a
WHERE c.owner_actor_id = a.id AND c.owner_team_id IS NULL AND a.team_id IS NOT NULL;
`;

// Personalização do PDF de orçamento: logo enviada do computador, texto legal
// e paleta de cores por organização.
const step83QuotePdfBranding = `
DO $$ BEGIN
  ALTER TABLE online_quote_templates ADD COLUMN logo_url TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN legal_text TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN primary_color VARCHAR(7) DEFAULT '#202D3D';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN accent_color VARCHAR(7) DEFAULT '#1E5AAF';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes_config ADD COLUMN text_color VARCHAR(7) DEFAULT '#282828';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
`;

const step79MigrateRepPortalData = `
DO $$ BEGIN
  ALTER TABLE com_customers ADD COLUMN legacy_rep_portal_company_id UUID;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quotes ADD COLUMN legacy_rep_portal_quote_id UUID;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE online_quote_items ADD COLUMN legacy_rep_portal_quote_item_id UUID;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE com_sales ADD COLUMN legacy_rep_portal_order_id UUID;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE com_sale_items ADD COLUMN legacy_rep_portal_order_item_id UUID;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_com_customers_legacy_rp ON com_customers(legacy_rep_portal_company_id) WHERE legacy_rep_portal_company_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_online_quotes_legacy_rp ON online_quotes(legacy_rep_portal_quote_id) WHERE legacy_rep_portal_quote_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_online_quote_items_legacy_rp ON online_quote_items(legacy_rep_portal_quote_item_id) WHERE legacy_rep_portal_quote_item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_com_sales_legacy_rp ON com_sales(legacy_rep_portal_order_id) WHERE legacy_rep_portal_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_com_sale_items_legacy_rp ON com_sale_items(legacy_rep_portal_order_item_id) WHERE legacy_rep_portal_order_item_id IS NOT NULL;

-- 1) com_actors para representantes com linked_user_id que já usam o portal antigo
DO $$
BEGIN
  INSERT INTO com_actors (organization_id, user_id, name, email, profile, status, created_by)
  SELECT DISTINCT r.organization_id, r.linked_user_id, u.name, u.email, 'vendedor', 'active', r.linked_user_id
  FROM crm_representatives r
  JOIN users u ON u.id = r.linked_user_id
  WHERE r.linked_user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM com_actors ca WHERE ca.user_id = r.linked_user_id)
    AND (
      EXISTS (SELECT 1 FROM rep_portal_companies x WHERE x.representative_id = r.id)
      OR EXISTS (SELECT 1 FROM rep_portal_quotes x WHERE x.representative_id = r.id)
      OR EXISTS (SELECT 1 FROM rep_portal_orders x WHERE x.representative_id = r.id)
    );
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- 2) Clientes (rep_portal_companies -> com_customers)
DO $$
BEGIN
  INSERT INTO com_customers
    (organization_id, owner_actor_id, type, company_name, trade_name, cnpj, state_registration,
     phone, email, contact_name, zip_code, address, address_number, address_complement,
     neighborhood, city, state, notes, created_by, updated_by, created_at, legacy_rep_portal_company_id)
  SELECT c.organization_id, ca.id, 'pj', c.company_name, c.trade_name, c.cnpj, c.state_registration,
         c.contact_phone, c.contact_email, c.contact_name, c.address_zip_code, c.address_street,
         c.address_number, c.address_complement, c.address_district, c.address_city, c.address_state,
         c.notes, ca.id, ca.id, c.created_at, c.id
  FROM rep_portal_companies c
  JOIN crm_representatives r ON r.id = c.representative_id
  JOIN com_actors ca ON ca.user_id = r.linked_user_id
  WHERE NOT EXISTS (SELECT 1 FROM com_customers ex WHERE ex.legacy_rep_portal_company_id = c.id)
  ON CONFLICT (organization_id, cnpj) WHERE cnpj IS NOT NULL AND cnpj <> '' DO NOTHING;
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- 3) Orçamentos (rep_portal_quotes -> online_quotes)
DO $$
BEGIN
  INSERT INTO online_quotes
    (organization_id, actor_id, customer_id, price_list_id, status, client_name, client_document,
     client_email, client_phone, subtotal_value, discount_value, total_value, notes, quote_number, created_at, legacy_rep_portal_quote_id)
  SELECT q.organization_id, ca.id,
         (SELECT id FROM com_customers WHERE legacy_rep_portal_company_id = q.company_id),
         q.price_list_id, q.status, q.company_name, q.client_document, q.client_email, q.client_phone,
         q.subtotal_value, q.discount_value, q.total_value, q.notes, q.code, q.created_at, q.id
  FROM rep_portal_quotes q
  JOIN crm_representatives r ON r.id = q.representative_id
  JOIN com_actors ca ON ca.user_id = r.linked_user_id
  WHERE NOT EXISTS (SELECT 1 FROM online_quotes ex WHERE ex.legacy_rep_portal_quote_id = q.id);
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- 3b) Itens dos orçamentos migrados
DO $$
BEGIN
  INSERT INTO online_quote_items
    (quote_id, product_code, product_name, description, quantity, unit_price, cost_price, total_price, discount_percent, legacy_rep_portal_quote_item_id)
  SELECT nq.id, qi.product_code, qi.product_name, qi.description, qi.quantity, qi.unit_price, 0, qi.total_price, 0, qi.id
  FROM rep_portal_quote_items qi
  JOIN online_quotes nq ON nq.legacy_rep_portal_quote_id = qi.quote_id
  WHERE NOT EXISTS (SELECT 1 FROM online_quote_items ex WHERE ex.legacy_rep_portal_quote_item_id = qi.id);
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- 4) Vendas (rep_portal_orders -> com_sales)
DO $$
BEGIN
  INSERT INTO com_sales
    (organization_id, quote_id, customer_id, actor_id, status, client_name, client_document,
     subtotal_value, discount_value, freight_value, total_value, notes, sale_number, created_by, created_at, legacy_rep_portal_order_id)
  SELECT o.organization_id,
         (SELECT id FROM online_quotes WHERE legacy_rep_portal_quote_id = o.quote_id),
         (SELECT id FROM com_customers WHERE legacy_rep_portal_company_id = o.company_id),
         ca.id,
         CASE WHEN o.status ILIKE '%cancel%' THEN 'canceled' ELSE 'confirmed' END,
         o.company_name, o.client_document, o.total_value, 0, 0, o.total_value, o.notes, o.order_number, ca.id, o.created_at, o.id
  FROM rep_portal_orders o
  JOIN crm_representatives r ON r.id = o.representative_id
  JOIN com_actors ca ON ca.user_id = r.linked_user_id
  WHERE NOT EXISTS (SELECT 1 FROM com_sales ex WHERE ex.legacy_rep_portal_order_id = o.id);
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- 4b) Itens das vendas migradas
DO $$
BEGIN
  INSERT INTO com_sale_items
    (sale_id, product_code, product_name, description, quantity, unit_price, total_price, discount_percent, legacy_rep_portal_order_item_id)
  SELECT ns.id, oi.product_code, oi.product_name, oi.description, oi.quantity, oi.unit_price, oi.total_price, 0, oi.id
  FROM rep_portal_order_items oi
  JOIN com_sales ns ON ns.legacy_rep_portal_order_id = oi.order_id
  WHERE NOT EXISTS (SELECT 1 FROM com_sale_items ex WHERE ex.legacy_rep_portal_order_item_id = oi.id);
EXCEPTION WHEN undefined_table THEN NULL; END $$;
`;





const step69Devolucoes = `
CREATE TABLE IF NOT EXISTS devolucoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  numero SERIAL,
  contact_id UUID,
  deal_id UUID,
  customer_name VARCHAR(255) NOT NULL,
  customer_document VARCHAR(40),
  customer_whatsapp VARCHAR(50),
  customer_email VARCHAR(255),
  customer_address TEXT,
  opened_channel VARCHAR(20) DEFAULT 'sac',
  seller_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(40) DEFAULT 'solicitado',
  priority VARCHAR(10) DEFAULT 'normal',
  reason VARCHAR(40) DEFAULT 'defeito',
  description TEXT,
  original_order_number VARCHAR(80),
  original_invoice_number VARCHAR(80),
  original_invoice_date DATE,
  inbound_invoice_number VARCHAR(80),
  inbound_invoice_key VARCHAR(80),
  inbound_invoice_date DATE,
  inbound_invoice_value NUMERIC(14,2),
  received_at TIMESTAMPTZ,
  received_by UUID REFERENCES users(id) ON DELETE SET NULL,
  analysis_status VARCHAR(40),
  analysis_decision VARCHAR(40),
  analysis_report TEXT,
  analyzed_at TIMESTAMPTZ,
  analyzed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  customer_notified_at TIMESTAMPTZ,
  customer_notification_channel VARCHAR(20),
  customer_notification_notes TEXT,
  outbound_invoice_number VARCHAR(80),
  outbound_invoice_date DATE,
  outbound_invoice_value NUMERIC(14,2),
  outbound_tracking_code VARCHAR(80),
  outbound_carrier VARCHAR(120),
  outbound_sent_at TIMESTAMPTZ,
  inbound_carrier VARCHAR(120),
  inbound_tracking_code VARCHAR(80),
  inbound_freight_cost NUMERIC(12,2) DEFAULT 0,
  inbound_freight_status VARCHAR(40),
  outbound_freight_cost NUMERIC(12,2) DEFAULT 0,
  outbound_freight_status VARCHAR(40),
  resolution_summary TEXT,
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_devolucoes_org ON devolucoes(organization_id);
CREATE INDEX IF NOT EXISTS idx_devolucoes_status ON devolucoes(status);
CREATE INDEX IF NOT EXISTS idx_devolucoes_seller ON devolucoes(seller_user_id);
CREATE INDEX IF NOT EXISTS idx_devolucoes_contact ON devolucoes(contact_id);
CREATE INDEX IF NOT EXISTS idx_devolucoes_created_at ON devolucoes(created_at);

CREATE TABLE IF NOT EXISTS devolucao_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  devolucao_id UUID NOT NULL REFERENCES devolucoes(id) ON DELETE CASCADE,
  sku VARCHAR(80),
  product_name VARCHAR(255) NOT NULL,
  quantity NUMERIC(12,2) DEFAULT 1,
  serial_number VARCHAR(120),
  unit_value NUMERIC(12,2),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_devolucao_itens_dev ON devolucao_itens(devolucao_id);

CREATE TABLE IF NOT EXISTS devolucao_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  devolucao_id UUID NOT NULL REFERENCES devolucoes(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL,
  from_status VARCHAR(40),
  to_status VARCHAR(40),
  message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_devolucao_eventos_dev ON devolucao_eventos(devolucao_id);
CREATE INDEX IF NOT EXISTS idx_devolucao_eventos_created ON devolucao_eventos(created_at);

CREATE TABLE IF NOT EXISTS devolucao_anexos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  devolucao_id UUID NOT NULL REFERENCES devolucoes(id) ON DELETE CASCADE,
  category VARCHAR(40) DEFAULT 'foto',
  name VARCHAR(255),
  url TEXT NOT NULL,
  mimetype VARCHAR(100),
  size INTEGER,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_devolucao_anexos_dev ON devolucao_anexos(devolucao_id);

CREATE TABLE IF NOT EXISTS devolucao_sla_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  status VARCHAR(40) NOT NULL,
  hours INTEGER NOT NULL DEFAULT 24,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (organization_id, status)
);
CREATE INDEX IF NOT EXISTS idx_devolucao_sla_configs_org ON devolucao_sla_configs(organization_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.devolucao_sla_configs TO authenticated;
GRANT ALL ON public.devolucao_sla_configs TO service_role;
ALTER TABLE public.devolucao_sla_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage SLA config in their org"
  ON public.devolucao_sla_configs
  FOR ALL
  TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM organization_members WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM organization_members WHERE user_id = auth.uid()
    )
  );
`;

const migrationSteps = [

  { name: 'Enums', sql: step1Enums, critical: true },
  { name: 'Core Tables (users, plans)', sql: step2CoreTables.sql, critical: true },
  { name: 'Core Table Fixes', sql: step2bFixes.sql, critical: true },

  { name: 'Organizations', sql: step3Organizations, critical: true },
  { name: 'User Relations', sql: step4UserRelations, critical: true },

  { name: 'Connections', sql: step5Connections, critical: true },
  { name: 'Contacts & Messages', sql: step6ContactsMessages, critical: false },
  { name: 'Campaigns', sql: step7Campaigns, critical: false },
  { name: 'Asaas Integration', sql: step8Asaas, critical: false },
  { name: 'Chat System', sql: step9Chat, critical: false },
  { name: 'System Settings', sql: step10Settings, critical: false },
  { name: 'Indexes', sql: step11Indexes, critical: false },
  { name: 'Attendance Status', sql: step12Attendance, critical: false },
  { name: 'Departments / Queues', sql: step17Departments, critical: false },
  { name: 'Departments Conversations Link', sql: step17bDepartmentConversations, critical: false },
  { name: 'Chatbots System', sql: step13Chatbots, critical: false },
  { name: 'Chatbot Permissions', sql: step14ChatbotPermissions, critical: false },
  { name: 'Chatbot Team & Keywords', sql: step15ChatbotTeamKeywords, critical: false },
  { name: 'Independent Flows', sql: step16IndependentFlows, critical: false },
  { name: 'CRM System', sql: step18CRM, critical: false },
  { name: 'CRM Config', sql: step19CRMConfig, critical: false },
  { name: 'CRM Migrations', sql: step20CRMMigrations, critical: false },
  { name: 'CRM Prospects', sql: step21Prospects, critical: false },
  { name: 'CRM Automation', sql: step22CRMAutomation, critical: false },
  { name: 'Email System', sql: step23Email, critical: false },
  { name: 'Google Calendar', sql: step24GoogleCalendar, critical: false },
  { name: 'AI Agents', sql: step25AIAgents, critical: false },
  { name: 'External Forms', sql: step26ExternalForms, critical: false },
  { name: 'Lead Distribution', sql: step27LeadDistribution, critical: false },
  { name: 'Lead Scoring', sql: step28LeadScoring, critical: false },
  { name: 'Conversation Summaries', sql: step29ConversationSummaries, critical: false },
  { name: 'Nurturing Sequences', sql: step30NurturingSequences, critical: false },
  { name: 'CTWA Analytics', sql: step31CTWAAnalytics, critical: false },
  { name: 'Group Secretary', sql: step32GroupSecretary, critical: false },
  { name: 'Ghost Audit Logs', sql: step33GhostAudit, critical: false },
  { name: 'Ghost Saved Analyses', sql: step34GhostSavedAnalyses, critical: false },
  { name: 'Group Funnels', sql: step35GroupFunnels, critical: false },
  { name: 'Projects Module', sql: step36Projects, critical: false },
  { name: 'User Permissions', sql: step37Permissions, critical: false },
  { name: 'Permission Templates', sql: step38PermissionTemplates, critical: false },
  { name: 'Representatives Module', sql: step39Representatives, critical: false },
  { name: 'Meetings Module', sql: step40Meetings, critical: false },
  { name: 'Schedule Blocks', sql: step41ScheduleBlocks, critical: false },
  { name: 'Internal Chat', sql: step42InternalChat, critical: false },
  { name: 'Default Permission Templates', sql: step43DefaultTemplates, critical: false },
  { name: 'Sales Positions', sql: step44SalesPositions, critical: false },
  { name: 'Homologation Module', sql: step45Homologation, critical: false },
  { name: 'Task Boards Module', sql: step46TaskBoards, critical: false },
  { name: 'Task Board Enhancements', sql: step47TaskBoardEnhancements, critical: false },
  { name: 'Lead Gleego Module', sql: step48LeadGleego, critical: false },
  { name: 'Task Card Type Column', sql: step49TaskCardType, critical: false },
  { name: 'External Visits Module', sql: step50ExternalVisits, critical: false },
  { name: 'ERP Billing Records', sql: step51ERPBilling, critical: false },
  { name: 'Quote Import Mappings', sql: step52QuoteImportMappings, critical: false },
  { name: 'Field Captures (Captador)', sql: step53FieldCaptures, critical: false },
  { name: 'Document Signatures', sql: step54DocumentSignatures, critical: false },
  { name: 'Captador Segments & Distribution', sql: step55CaptadorSegments, critical: false },
  { name: 'Logistics Module', sql: step56Logistics, critical: false },
  { name: 'CRM Deal Quote Fields', sql: step57DealQuoteFields, critical: false },
  { name: 'CNAE Groups', sql: step58CnaeGroups, critical: false },
  { name: 'Expense Reports', sql: step59Expenses, critical: false },
  { name: 'AI Expense Contacts', sql: step60AIExpenseContacts, critical: false },
  { name: 'Licitacao AI Module', sql: step61LicitacaoAI, critical: false },
  { name: 'Surveys Module', sql: step62Surveys, critical: false },
  { name: 'Online Quotes Module', sql: step63OnlineQuotes, critical: false },
  { name: 'Online Quotes Images', sql: step64OnlineQuotesImages, critical: false },
  { name: 'Online Quote Templates', sql: step65OnlineQuoteTemplates, critical: false },
  { name: 'Online Quote Items Discount', sql: step66OnlineQuoteItemsDiscount, critical: false },
  { name: 'Calculator Categories', sql: step67CalcCategories, critical: false },
  { name: 'NFC Cards Module', sql: step68NFC, critical: false },
  { name: 'Devoluções (RMA)', sql: step69Devolucoes, critical: false },
  { name: 'EAD (Cursos & Certificados)', sql: step70EAD, critical: false },
  { name: 'RH Punches & Employment', sql: step71RhPunches, critical: false },
  { name: 'Representatives Portal (Isolated)', sql: step72RepresentativesPortal, critical: false },
  { name: 'Portal Comercial (Core)', sql: step73ComercialPortalCore, critical: false },
  { name: 'Portal Comercial (Catálogo & Clientes)', sql: step74ComercialCatalogCustomers, critical: false },
  { name: 'Portal Comercial (Orçamentos)', sql: step75ComercialQuotes, critical: false },
  { name: 'Portal Comercial (Oportunidades & Vendas)', sql: step76ComercialOpportunitiesSales, critical: false },
  { name: 'Portal Comercial (Comissão)', sql: step77ComercialCommission, critical: false },
  { name: 'Portal Comercial (Auditoria)', sql: step78ComercialAudit, critical: false },
  { name: 'Portal Comercial (Migração de dados do rep_portal_* antigo)', sql: step79MigrateRepPortalData, critical: false },
  { name: 'Portal Comercial (Marketing)', sql: step80Marketing, critical: false },
  { name: 'Portal Comercial (Catálogos PDF)', sql: step81ComercialPdfCatalogs, critical: false },
  { name: 'Portal Comercial (Cliente por equipe)', sql: step82ComercialCustomerTeamOwner, critical: false },
  { name: 'Portal Comercial (Personalização do PDF)', sql: step83QuotePdfBranding, critical: false },
  { name: 'Portal Comercial (Aceite do cliente na proposta)', sql: step84QuoteAcceptance, critical: false },
  { name: 'Portal Comercial (Formas de pagamento)', sql: step85PaymentMethods, critical: false },
];



export async function initDatabase() {
  console.log('Initializing database in steps...');
  let successCount = 0;
  let failedSteps = [];
  let criticalFailure = false;
  for (const step of migrationSteps) {
    try {
      console.log('  -> Step: ' + step.name + '...');
      // Log the SQL to help debug when it fails
      // console.log('  Executing SQL for ' + step.name);
      const client = await pool.connect();
      try {
        await client.query(step.sql);
      } finally {
        client.release();
      }
      console.log('  OK ' + step.name + ' - OK');
      successCount++;
    } catch (error) {
      console.error('  ERR ' + step.name + ' - FAILED: ' + error.message);
      failedSteps.push({ name: step.name, error: error.message });
      if (step.critical) {
        criticalFailure = true;
        console.error('  Critical step failed, stopping initialization');
        break;
      }
    }
  }
  console.log('');
  console.log('Database initialization summary:');
  console.log('   - Steps completed: ' + successCount + '/' + migrationSteps.length);
  if (failedSteps.length > 0) {
    console.log('   - Failed steps: ' + failedSteps.map(s => s.name).join(', '));
  }
  if (criticalFailure) {
    console.error('Database initialization failed (critical step error)');
    return false;
  }
  if (failedSteps.length === 0) {
    console.log('Database initialized successfully!');
  } else {
    console.log('Database initialized with warnings');
  }
  try {
    const orphans = await pool.query(
      "SELECT u.id, u.name, u.email FROM users u WHERE NOT EXISTS (SELECT 1 FROM organization_members om WHERE om.user_id = u.id)"
    );
    for (const user of orphans.rows) {
      const slug = (user.name || 'org').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        + '-' + Date.now().toString(36);
      const orgRes = await pool.query(
        "INSERT INTO organizations (name, slug, modules_enabled) VALUES ($1, $2, '{\"campaigns\":true,\"billing\":true,\"groups\":true,\"scheduled_messages\":true,\"chatbots\":true,\"chat\":true,\"crm\":true}'::jsonb) RETURNING id",
        [user.name || 'Organização', slug]
      );
      await pool.query(
        "INSERT INTO organization_members (organization_id, user_id, role) VALUES ($1, $2, 'owner')",
        [orgRes.rows[0].id, user.id]
      );
      console.log('  Created organization for orphaned user: ' + user.email);
    }
  } catch (e) {
    console.error('  Failed to fix orphaned users: ' + e.message);
  }
  return true;
}
