<?php
/**
 * Plugin Name:       AI FLOW Chat & Booking Widget
 * Plugin URI:        https://www.aiflow.today/install
 * Description:       Adds the AI FLOW talking Dalmatian assistant (Flo) for sales, lead capture, and appointment booking to your WordPress site in one minute.
 * Version:           1.0.0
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

define( 'AI_FLOW_WIDGET_VERSION', '1.0.0' );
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
		esc_html__( 'Company ID', 'ai-flow-chat-booking-widget' ),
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
	echo '<p>' . esc_html__( 'Enter your AI FLOW Company ID from your AI FLOW workspace (Settings or Install page). Once saved, the chat and booking widget loads automatically on your storefront.', 'ai-flow-chat-booking-widget' ) . '</p>';
}

/**
 * Render Company ID input.
 */
function ai_flow_render_company_id_field() {
	$company_id = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	printf(
		'<input type="text" id="ai_flow_company_id" name="ai_flow_company_id" value="%s" class="regular-text" placeholder="your-workspace-id" autocomplete="off" />',
		esc_attr( $company_id )
	);
	echo '<p class="description">' . esc_html__( 'Found in your AI FLOW dashboard under Install or Settings (Workspace id).', 'ai-flow-chat-booking-widget' ) . '</p>';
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

	$company_id   = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	$platform_url = ai_flow_sanitize_platform_url( get_option( 'ai_flow_platform_url', AI_FLOW_DEFAULT_PLATFORM_URL ) );
	?>
	<div class="wrap">
		<h1><?php echo esc_html__( 'AI FLOW Chat & Booking Widget', 'ai-flow-chat-booking-widget' ); ?></h1>

		<?php if ( '' !== $company_id ) : ?>
			<div class="notice notice-success inline">
				<p>
					<?php
					printf(
						/* translators: %s: script URL */
						esc_html__( 'Active: loading AI FLOW widget from %s.', 'ai-flow-chat-booking-widget' ),
						'<code>' . esc_html( $platform_url . '/widget.js' ) . '</code>'
					);
					?>
				</p>
			</div>
		<?php else : ?>
			<div class="notice notice-warning inline">
				<p><?php echo esc_html__( 'Add your Company ID below to enable the chat widget on your site.', 'ai-flow-chat-booking-widget' ); ?></p>
			</div>
		<?php endif; ?>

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

	$company_id = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	if ( '' === $company_id ) {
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
 * Attach the data-company-id attribute to the enqueued widget script via core attributes filter.
 *
 * @param array<string, mixed> $attributes Script tag attributes.
 * @return array<string, mixed>
 */
function ai_flow_widget_script_attributes( $attributes ) {
	if ( ! isset( $attributes['id'] ) || 'ai-flow-chat-booking-widget-js' !== $attributes['id'] ) {
		return $attributes;
	}

	$company_id = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	if ( '' !== $company_id ) {
		$attributes['data-company-id'] = $company_id;
	}

	return $attributes;
}
add_filter( 'wp_script_attributes', 'ai_flow_widget_script_attributes' );
