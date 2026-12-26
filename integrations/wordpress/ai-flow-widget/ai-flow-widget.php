<?php
/**
 * Plugin Name:       AI FLOW Chat & Booking Widget
 * Plugin URI:        https://www.aiflow.today/install
 * Description:       Adds the AI FLOW talking Dalmatian assistant (Flo) for sales, lead capture, and appointment booking to your WordPress site automatically upon activation.
 * Version:           1.1.0
 * Requires at least: 6.3
 * Requires PHP:      7.4
 * Author:            AI FLOW
 * Author URI:        https://www.aiflow.today/about
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       ai-flow-chat-booking-widget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AI_FLOW_WIDGET_VERSION', '1.1.0' );
define( 'AI_FLOW_DEFAULT_PLATFORM_URL', 'https://www.aiflow.today' );

/**
 * Sanitize the AI FLOW Company ID option.
 *
 * @param mixed $value Raw option value.
 * @return string
 */
function ai_flow_sanitize_company_id( $value ) {
	$clean = sanitize_text_field( is_scalar( $value ) ? (string) $value : '' );
	$clean = preg_replace( '/[^A-Za-z0-9._-]/', '', trim( $clean ) );
	return substr( (string) $clean, 0, 80 );
}

/**
 * Generate a deterministic, unique Company ID for this WordPress site automatically.
 *
 * @return string
 */
function ai_flow_generate_company_id() {
	$home = home_url();
	$host = wp_parse_url( $home, PHP_URL_HOST );
	$slug = strtolower( is_string( $host ) ? $host : 'site' );
	$slug = preg_replace( '/^www\./', '', $slug );
	$slug = preg_replace( '/[^a-z0-9]+/', '-', (string) $slug );
	$slug = trim( (string) $slug, '-' );
	if ( '' === $slug ) {
		$slug = 'site';
	}
	$slug = substr( $slug, 0, 32 );
	$hash = substr( hash( 'sha256', $home . '|' . wp_salt( 'auth' ) ), 0, 6 );
	return 'wp-' . $slug . '-' . $hash;
}

/**
 * Return the active Company ID, auto-generating and persisting one if empty so
 * Flo starts working immediately after plugin activation with zero manual setup.
 *
 * @return string
 */
function ai_flow_get_or_create_company_id() {
	$company_id = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	if ( '' === $company_id ) {
		$company_id = ai_flow_generate_company_id();
		update_option( 'ai_flow_company_id', $company_id );
	}
	return $company_id;
}

/**
 * Auto-provision a unique Company ID immediately upon plugin activation.
 */
function ai_flow_activate_plugin() {
	ai_flow_get_or_create_company_id();
	if ( '' === get_option( 'ai_flow_platform_url', '' ) ) {
		update_option( 'ai_flow_platform_url', AI_FLOW_DEFAULT_PLATFORM_URL );
	}
}
register_activation_hook( __FILE__, 'ai_flow_activate_plugin' );

/**
 * Sanitize the AI FLOW Platform URL option, falling back to the default origin.
 *
 * @param mixed $value Raw option value.
 * @return string
 */
function ai_flow_sanitize_platform_url( $value ) {
	$raw = sanitize_text_field( is_scalar( $value ) ? (string) $value : '' );
	$raw = trim( $raw );
	if ( '' === $raw ) {
		return AI_FLOW_DEFAULT_PLATFORM_URL;
	}

	$url = esc_url_raw( $raw, array( 'https', 'http' ) );
	if ( '' === $url ) {
		return AI_FLOW_DEFAULT_PLATFORM_URL;
	}

	return untrailingslashit( $url );
}

/**
 * Handle 1-click return from AI FLOW account connection and save the workspace Company ID.
 */
function ai_flow_handle_one_click_connect() {
	if ( ! is_admin() || ! current_user_can( 'manage_options' ) ) {
		return;
	}

	if ( empty( $_GET['page'] ) || 'ai-flow-widget' !== $_GET['page'] ) {
		return;
	}

	if ( empty( $_GET['ai_flow_connect'] ) || empty( $_GET['ai_flow_company_id'] ) || empty( $_GET['ai_flow_nonce'] ) ) {
		return;
	}

	$nonce = sanitize_text_field( wp_unslash( $_GET['ai_flow_nonce'] ) );
	if ( ! wp_verify_nonce( $nonce, 'ai_flow_connect_account' ) ) {
		return;
	}

	$new_company_id = ai_flow_sanitize_company_id( wp_unslash( $_GET['ai_flow_company_id'] ) );
	if ( '' !== $new_company_id ) {
		update_option( 'ai_flow_company_id', $new_company_id );
		update_option( 'ai_flow_account_linked', '1' );
		wp_safe_redirect(
			add_query_arg(
				array(
					'page'              => 'ai-flow-widget',
					'ai_flow_connected' => '1',
				),
				admin_url( 'options-general.php' )
			)
		);
		exit;
	}
}
add_action( 'admin_init', 'ai_flow_handle_one_click_connect' );

/**
 * Register plugin settings.
 */
function ai_flow_register_settings() {
	register_setting(
		'ai_flow_widget_group',
		'ai_flow_company_id',
		array(
			'type'              => 'string',
			'sanitize_callback' => 'ai_flow_sanitize_company_id',
			'default'           => '',
		)
	);

	register_setting(
		'ai_flow_widget_group',
		'ai_flow_platform_url',
		array(
			'type'              => 'string',
			'sanitize_callback' => 'ai_flow_sanitize_platform_url',
			'default'           => AI_FLOW_DEFAULT_PLATFORM_URL,
		)
	);

	add_settings_section(
		'ai_flow_widget_main',
		esc_html__( 'Widget Configuration', 'ai-flow-chat-booking-widget' ),
		'ai_flow_widget_section_description',
		'ai-flow-widget'
	);

	add_settings_field(
		'ai_flow_company_id',
		esc_html__( 'Company ID (Auto-generated)', 'ai-flow-chat-booking-widget' ),
		'ai_flow_render_company_id_field',
		'ai-flow-widget',
		'ai_flow_widget_main',
		array( 'label_for' => 'ai_flow_company_id' )
	);

	add_settings_field(
		'ai_flow_platform_url',
		esc_html__( 'Platform URL', 'ai-flow-chat-booking-widget' ),
		'ai_flow_render_platform_url_field',
		'ai-flow-widget',
		'ai_flow_widget_main',
		array( 'label_for' => 'ai_flow_platform_url' )
	);
}
add_action( 'admin_init', 'ai_flow_register_settings' );

/**
 * Add Settings -> AI FLOW menu page.
 */
function ai_flow_add_settings_page() {
	add_options_page(
		esc_html__( 'AI FLOW Settings', 'ai-flow-chat-booking-widget' ),
		esc_html__( 'AI FLOW', 'ai-flow-chat-booking-widget' ),
		'manage_options',
		'ai-flow-widget',
		'ai_flow_render_settings_page'
	);
}
add_action( 'admin_menu', 'ai_flow_add_settings_page' );

/**
 * Add a quick Settings link on the Plugins list page.
 *
 * @param array<int, string> $links Existing action links.
 * @return array<int, string>
 */
function ai_flow_plugin_action_links( $links ) {
	$url           = admin_url( 'options-general.php?page=ai-flow-widget' );
	$settings_link = '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'ai-flow-chat-booking-widget' ) . '</a>';
	array_unshift( $links, $settings_link );
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'ai_flow_plugin_action_links' );

/**
 * Render section intro text.
 */
function ai_flow_widget_section_description() {
	echo '<p>' . esc_html__( 'Your Company ID is generated automatically upon activation so Flo works right away with zero setup. Click "Connect AI FLOW Account" above at any time to link leads, bookings, and Stripe payments to your AI FLOW dashboard.', 'ai-flow-chat-booking-widget' ) . '</p>';
}

/**
 * Render Company ID input.
 */
function ai_flow_render_company_id_field() {
	$company_id = ai_flow_get_or_create_company_id();
	printf(
		'<input type="text" id="ai_flow_company_id" name="ai_flow_company_id" value="%s" class="regular-text code" autocomplete="off" />',
		esc_attr( $company_id )
	);
	echo '<p class="description">' . esc_html__( 'Generated automatically for your site. No manual editing needed unless you want to enter a specific workspace ID.', 'ai-flow-chat-booking-widget' ) . '</p>';
}

/**
 * Render Platform URL input.
 */
function ai_flow_render_platform_url_field() {
	$platform_url = ai_flow_sanitize_platform_url( get_option( 'ai_flow_platform_url', AI_FLOW_DEFAULT_PLATFORM_URL ) );
	printf(
		'<input type="url" id="ai_flow_platform_url" name="ai_flow_platform_url" value="%s" class="regular-text code" placeholder="%s" />',
		esc_attr( $platform_url ),
		esc_attr( AI_FLOW_DEFAULT_PLATFORM_URL )
	);
	echo '<p class="description">' . esc_html__( 'Leave as default unless you host AI FLOW on a custom domain.', 'ai-flow-chat-booking-widget' ) . '</p>';
}

/**
 * Render the Settings -> AI FLOW admin screen.
 */
function ai_flow_render_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}

	$company_id   = ai_flow_get_or_create_company_id();
	$platform_url = ai_flow_sanitize_platform_url( get_option( 'ai_flow_platform_url', AI_FLOW_DEFAULT_PLATFORM_URL ) );
	$linked       = '1' === get_option( 'ai_flow_account_linked', '0' );
	$just_linked  = isset( $_GET['ai_flow_connected'] ) && '1' === $_GET['ai_flow_connected']; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
	$connect_url  = add_query_arg(
		array(
			'return_url' => admin_url( 'options-general.php' ),
			'nonce'      => wp_create_nonce( 'ai_flow_connect_account' ),
			'site'       => wp_parse_url( home_url(), PHP_URL_HOST ),
		),
		$platform_url . '/connect/wordpress'
	);
	?>
	<div class="wrap">
		<h1><?php echo esc_html__( 'AI FLOW Chat & Booking Widget', 'ai-flow-chat-booking-widget' ); ?></h1>

		<?php if ( $just_linked ) : ?>
			<div class="notice notice-success is-dismissible">
				<p><?php echo esc_html__( 'Connected! Your WordPress site is now linked to your AI FLOW workspace.', 'ai-flow-chat-booking-widget' ); ?></p>
			</div>
		<?php endif; ?>

		<div class="notice notice-success inline">
			<p>
				<?php
				printf(
					/* translators: 1: script URL, 2: Company ID */
					esc_html__( 'Active automatically: Flo is live on your site via %1$s (ID: %2$s).', 'ai-flow-chat-booking-widget' ),
					'<code>' . esc_html( $platform_url . '/widget.js' ) . '</code>',
					'<code>' . esc_html( $company_id ) . '</code>'
				);
				?>
			</p>
		</div>

		<p style="margin: 16px 0;">
			<a href="<?php echo esc_url( $connect_url ); ?>" class="button button-primary button-hero">
				<?php
				echo esc_html(
					$linked
						? __( 'Reconnect AI FLOW Account (1 click)', 'ai-flow-chat-booking-widget' )
						: __( 'Connect AI FLOW Account (1 click)', 'ai-flow-chat-booking-widget' )
				);
				?>
			</a>
			<a href="<?php echo esc_url( $platform_url . '/dashboard' ); ?>" target="_blank" rel="noopener noreferrer" class="button button-secondary button-hero" style="margin-left: 8px;">
				<?php echo esc_html__( 'Open AI FLOW Dashboard', 'ai-flow-chat-booking-widget' ); ?>
			</a>
		</p>

		<form method="post" action="options.php">
			<?php
			settings_fields( 'ai_flow_widget_group' );
			do_settings_sections( 'ai-flow-widget' );
			submit_button( esc_html__( 'Save Changes', 'ai-flow-chat-booking-widget' ) );
			?>
		</form>
	</div>
	<?php
}

/**
 * Enqueue the AI FLOW widget script on the public frontend.
 */
function ai_flow_enqueue_widget_script() {
	if ( is_admin() ) {
		return;
	}

	$platform_url = ai_flow_sanitize_platform_url( get_option( 'ai_flow_platform_url', AI_FLOW_DEFAULT_PLATFORM_URL ) );
	$script_src   = $platform_url . '/widget.js';

	wp_enqueue_script(
		'ai-flow-chat-booking-widget',
		esc_url( $script_src ),
		array(),
		AI_FLOW_WIDGET_VERSION,
		array(
			'in_footer' => true,
			'strategy'  => 'defer',
		)
	);
}
add_action( 'wp_enqueue_scripts', 'ai_flow_enqueue_widget_script' );

/**
 * Attach data-company-id and data-site-name attributes to the enqueued widget script.
 *
 * @param array<string, mixed> $attributes Script tag attributes.
 * @return array<string, mixed>
 */
function ai_flow_widget_script_attributes( $attributes ) {
	if ( ! isset( $attributes['id'] ) || 'ai-flow-chat-booking-widget-js' !== $attributes['id'] ) {
		return $attributes;
	}

	$attributes['data-company-id'] = ai_flow_get_or_create_company_id();
	$site_name                     = sanitize_text_field( (string) get_bloginfo( 'name' ) );
	if ( '' !== $site_name ) {
		$attributes['data-site-name'] = substr( $site_name, 0, 60 );
	}

	return $attributes;
}
add_filter( 'wp_script_attributes', 'ai_flow_widget_script_attributes' );
