<?php
/**
 * Plugin Name:       AI FLOW Chat & Booking Widget
 * Plugin URI:        https://www.aiflow.today/install
 * Description:       Adds the AI FLOW sales, lead capture, and appointment booking chat widget to your WordPress site in one minute.
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            AI FLOW
 * Author URI:        https://www.aiflow.today/about
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       ai-flow-widget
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
		esc_html__( 'Widget Configuration', 'ai-flow-widget' ),
		'ai_flow_widget_section_description',
		'ai-flow-widget'
	);

	add_settings_field(
		'ai_flow_company_id',
		esc_html__( 'Company ID', 'ai-flow-widget' ),
		'ai_flow_render_company_id_field',
		'ai-flow-widget',
		'ai_flow_widget_main',
		array( 'label_for' => 'ai_flow_company_id' )
	);

	add_settings_field(
		'ai_flow_platform_url',
		esc_html__( 'Platform URL', 'ai-flow-widget' ),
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
		esc_html__( 'AI FLOW Settings', 'ai-flow-widget' ),
		esc_html__( 'AI FLOW', 'ai-flow-widget' ),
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
	$settings_link = '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'ai-flow-widget' ) . '</a>';
	array_unshift( $links, $settings_link );
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'ai_flow_plugin_action_links' );

/**
 * Render section intro text.
 */
function ai_flow_widget_section_description() {
	echo '<p>' . esc_html__( 'Enter your AI FLOW Company ID from your AI FLOW workspace (Settings or Install page). Once saved, the chat and booking widget loads automatically on your storefront.', 'ai-flow-widget' ) . '</p>';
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
	echo '<p class="description">' . esc_html__( 'Found in your AI FLOW dashboard under Install or Settings (Workspace id).', 'ai-flow-widget' ) . '</p>';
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
	echo '<p class="description">' . esc_html__( 'Leave as default unless you host AI FLOW on a custom domain.', 'ai-flow-widget' ) . '</p>';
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
		<h1><?php echo esc_html__( 'AI FLOW Chat & Booking Widget', 'ai-flow-widget' ); ?></h1>

		<?php if ( '' !== $company_id ) : ?>
			<div class="notice notice-success inline">
				<p>
					<?php
					printf(
						/* translators: %s: script URL */
						esc_html__( 'Active: loading AI FLOW widget from %s.', 'ai-flow-widget' ),
						'<code>' . esc_html( $platform_url . '/widget.js' ) . '</code>'
					);
					?>
				</p>
			</div>
		<?php else : ?>
			<div class="notice notice-warning inline">
				<p><?php echo esc_html__( 'Add your Company ID below to enable the chat widget on your site.', 'ai-flow-widget' ); ?></p>
			</div>
		<?php endif; ?>

		<form method="post" action="options.php">
			<?php
			settings_fields( 'ai_flow_widget_group' );
			do_settings_sections( 'ai-flow-widget' );
			submit_button( esc_html__( 'Save Changes', 'ai-flow-widget' ) );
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
		'ai-flow-widget',
		esc_url( $script_src ),
		array(),
		null,
		true
	);
}
add_action( 'wp_enqueue_scripts', 'ai_flow_enqueue_widget_script' );

/**
 * Attach data-company-id and defer attributes to the enqueued widget script tag.
 *
 * @param string $tag    The <script> tag for the enqueued script.
 * @param string $handle The script's registered handle.
 * @param string $src    The script's source URL.
 * @return string
 */
function ai_flow_script_loader_tag( $tag, $handle, $src ) {
	if ( 'ai-flow-widget' !== $handle ) {
		return $tag;
	}

	$company_id = ai_flow_sanitize_company_id( get_option( 'ai_flow_company_id', '' ) );
	if ( '' === $company_id ) {
		return '';
	}

	return sprintf(
		'<script src="%s" data-company-id="%s" defer></script>' . "\n",
		esc_url( $src ),
		esc_attr( $company_id )
	);
}
add_filter( 'script_loader_tag', 'ai_flow_script_loader_tag', 10, 3 );
